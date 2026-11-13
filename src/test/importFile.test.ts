import { beforeEach, describe, expect, it } from 'vitest'
import { strToU8 } from 'fflate'
import { buildXlsx, type Cell } from './xlsxFixture'
import {
  MAX_XLSX_BYTES,
  MAX_XLSX_ROWS,
  detectImportFileKind,
  readImportFile,
  importLimits,
} from '@/lib/importFile'
import { writeStatusCache } from '@/lib/statusCache'
import { parseCsvText } from '@/lib/csv'
import { parseCropsCsv } from '@/features/cultivos/cultivosCsv'

const file = (data: Uint8Array | string, name: string) =>
  new File([data as BlobPart], name, { type: 'application/octet-stream' })

// The caps come from the saved status of the signed-in user: no test inherits one.
beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

describe('detectImportFileKind', () => {
  it('tells formats apart by content, not by name', () => {
    expect(detectImportFileKind(buildXlsx([['a']]))).toBe('xlsx')
    expect(detectImportFileKind(buildXlsx([['a']], { 'xl/vbaProject.bin': strToU8('x') }))).toBe(
      'xlsm',
    )
    expect(
      detectImportFileKind(Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])),
    ).toBe('xls')
    expect(detectImportFileKind(strToU8('a,b\n1,2'))).toBe('csv')
    expect(detectImportFileKind(Uint8Array.from([1, 2, 0, 3]))).toBe('binary')
  })
})

describe('readImportFile', () => {
  it('passes a CSV through untouched', async () => {
    const res = await readImportFile(file('codigo,nombre\nA-1,Maiz', 'x.csv'))
    expect(res).toEqual({ ok: true, text: 'codigo,nombre\nA-1,Maiz' })
  })

  it('turns the first sheet of an .xlsx into CSV text the CSV parsers understand', async () => {
    const xlsx = buildXlsx([
      ['Código', 'Nombre', 'Peso', 'Fecha'],
      ['BOV-001', 'Lola, la "vaca"', 445.5, { date: 45000 }],
      [],
      ['BOV-002', 'Pepa', null, null],
    ])
    // The file is called .csv on purpose: only the content counts.
    const res = await readImportFile(file(xlsx, 'engañoso.csv'))
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const table = parseCsvText(res.text)
    expect(table[0]).toEqual(['Código', 'Nombre', 'Peso', 'Fecha'])
    expect(table[1]).toEqual(['BOV-001', 'Lola, la "vaca"', '445.5', '2023-03-15'])
    expect(table[2]).toEqual(['BOV-002', 'Pepa'])
  })

  it('does not evaluate formulas: text that looks like one stays text', async () => {
    const res = await readImportFile(file(buildXlsx([['a'], ['=1+1']]), 'f.xlsx'))
    expect(res).toEqual({ ok: true, text: 'a\n=1+1' })
  })

  it('refuses .xls, .xlsm and binary files with a readable reason', async () => {
    const xls = await readImportFile(
      file(Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0]), 'a.xlsx'),
    )
    expect(xls).toMatchObject({ ok: false })
    expect((xls as { error: string }).error).toContain('.xls')
    const xlsm = await readImportFile(
      file(buildXlsx([['a']], { 'xl/vbaProject.bin': strToU8('x') }), 'a.xlsx'),
    )
    expect((xlsm as { error: string }).error).toContain('macros')
    const bin = await readImportFile(file(Uint8Array.from([0x89, 0x50, 0, 0]), 'a.csv'))
    expect(bin.ok).toBe(false)
  })

  it('refuses a workbook over the size cap and one with too many rows', async () => {
    const big = new Uint8Array(MAX_XLSX_BYTES + 1)
    big.set([0x50, 0x4b, 0x03, 0x04])
    const tooBig = await readImportFile(file(big, 'big.xlsx'))
    expect(tooBig.ok).toBe(false)

    const rows: Cell[][] = [['a']]
    for (let i = 0; i < MAX_XLSX_ROWS + 1; i++) rows.push([String(i)])
    const tooLong = await readImportFile(file(buildXlsx(rows), 'long.xlsx'))
    expect(tooLong.ok).toBe(false)
    expect((tooLong as { error: string }).error).toContain(String(MAX_XLSX_ROWS))
  })

  it('takes its caps from the status the server published, not from its own constants', async () => {
    // A signed-in user whose saved status carries the server's caps.
    const payload = btoa(JSON.stringify({ user_id: 'u-1', tenant_id: 't-1' }))
    localStorage.setItem('tc_access', `h.${payload}.s`)
    writeStatusCache({
      import_limits: {
        max_file_bytes: 2 * 1024 * 1024,
        max_unpacked_bytes: 50 * 1024 * 1024,
        max_rows: 3,
        max_columns: 2,
      },
    })
    expect(importLimits()).toEqual({
      maxFileBytes: 2 * 1024 * 1024,
      maxUnpackedBytes: 50 * 1024 * 1024,
      maxRows: 3,
      maxColumns: 2,
    })

    // Four data rows are one over the server's cap of three.
    const tooLong = await readImportFile(
      file(buildXlsx([['a'], ['1'], ['2'], ['3'], ['4']]), 'long.xlsx'),
    )
    expect(tooLong).toMatchObject({ ok: false })
    expect((tooLong as { error: string }).error).toContain('más de 3 filas')

    // Three columns are cut to the server's two.
    const wide = await readImportFile(
      file(
        buildXlsx([
          ['a', 'b', 'c'],
          ['1', '2', '3'],
        ]),
        'w.xlsx',
      ),
    )
    expect(wide).toEqual({ ok: true, text: 'a,b\n1,2' })

    // A workbook over the server's 2 MB is refused with that figure.
    const big = new Uint8Array(2 * 1024 * 1024 + 1)
    big.set([0x50, 0x4b, 0x03, 0x04])
    const tooBig = await readImportFile(file(big, 'big.xlsx'))
    expect((tooBig as { error: string }).error).toBe('El archivo de Excel supera 2 MB.')
  })

  it('falls back to its own caps when the status has none, or an unusable one', () => {
    const fallback = {
      maxFileBytes: MAX_XLSX_BYTES,
      maxUnpackedBytes: 50 * 1024 * 1024,
      maxRows: MAX_XLSX_ROWS,
      maxColumns: 50,
    }
    // No session, so no saved status.
    expect(importLimits()).toEqual(fallback)

    const payload = btoa(JSON.stringify({ user_id: 'u-1', tenant_id: 't-1' }))
    localStorage.setItem('tc_access', `h.${payload}.s`)
    // A status saved before the field existed.
    writeStatusCache({ plan: 'semilla' })
    expect(importLimits()).toEqual(fallback)
    // A cap that is not a whole number above zero is ignored, one by one.
    writeStatusCache({ import_limits: { max_rows: 0, max_columns: '9', max_file_bytes: 1024 } })
    expect(importLimits()).toEqual({ ...fallback, maxFileBytes: 1024 })
  })

  it('refuses a corrupt zip', async () => {
    const res = await readImportFile(
      file(Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]), 'a.xlsx'),
    )
    expect(res.ok).toBe(false)
  })

  it('gives the CSV parsers the same rows as the equivalent CSV (cultivos)', async () => {
    const header = [
      'Codigo',
      'Tipo',
      'Variedad',
      'Hectareas',
      'Siembra',
      'CostoSiembra',
      'CostoMantenimiento',
    ]
    const res = await readImportFile(
      file(
        buildXlsx([
          header,
          ['CUL-001', 'Maíz', 'Amarillo', 2.5, { date: 45000 }, 0, 0],
          ['CUL-002', 'Maíz', 'Blanco', 'abc', { date: 45000 }, 0, 0],
        ]),
        'cultivos.xlsx',
      ),
    )
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const fromXlsx = parseCropsCsv(res.text)
    const fromCsv = parseCropsCsv(
      'Codigo,Tipo,Variedad,Hectareas,Siembra,CostoSiembra,CostoMantenimiento\nCUL-001,Maíz,Amarillo,2.5,2023-03-15,0,0\nCUL-002,Maíz,Blanco,abc,2023-03-15,0,0',
    )
    expect(fromXlsx).toEqual(fromCsv)
    expect(fromXlsx.rows.map((r) => r.ok)).toEqual([true, false])
  })
})
