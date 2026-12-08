import { describe, expect, it } from 'vitest'
import { strToU8 } from 'fflate'
import { buildXlsx, type Cell } from '@/test/xlsxFixture'
import {
  MAX_XLSX_BYTES,
  MAX_XLSX_ROWS,
  detectImportFileKind,
  readImportFile,
} from '@/lib/importFile'
import { parseCsvText } from '@/lib/csv'
import { parseCropsCsv } from '@/features/cultivos/cultivosCsv'

const file = (data: Uint8Array | string, name: string) =>
  new File([data as BlobPart], name, { type: 'application/octet-stream' })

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
    // A workbook number comes out with the comma the import reads.
    expect(table[1]).toEqual(['BOV-001', 'Lola, la "vaca"', '445,5', '2023-03-15'])
    expect(table[2]).toEqual(['BOV-002', 'Pepa'])
  })

  it('does not evaluate formulas: text that looks like one stays text', async () => {
    const res = await readImportFile(file(buildXlsx([['a'], ['=1+1']]), 'f.xlsx'))
    expect(res).toMatchObject({ ok: true, text: 'a\n=1+1' })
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
      'Fecha de siembra',
      'Costo de siembra',
      'Costo de mantenimiento',
      'Ubicación',
      'Nombre',
    ]
    const res = await readImportFile(
      file(
        buildXlsx([
          header,
          ['CER-001', 'Maíz', 'Amarillo', 2.5, { date: 45000 }, 0, 0, 'Lote 1', 'Maíz'],
          ['CER-002', 'Maíz', 'Blanco', 'abc', { date: 45000 }, 0, 0, 'Lote 1', 'Maíz'],
        ]),
        'cultivos.xlsx',
      ),
    )
    expect(res.ok).toBe(true)
    if (!res.ok) return
    // The workbook's 2.5 reaches the parser as "2,5", like the CSV writes it.
    const fromXlsx = parseCropsCsv(res.text)
    const fromCsv = parseCropsCsv(
      'Codigo,Tipo,Variedad,Hectareas,Siembra,CostoSiembra,CostoMantenimiento,Ubicación,Nombre\nCER-001,Maíz,Amarillo,"2,5",2023-03-15,0,0,Lote 1,Maíz\nCER-002,Maíz,Blanco,abc,2023-03-15,0,0,Lote 1,Maíz',
    )
    expect(fromXlsx).toEqual(fromCsv)
    expect(fromXlsx.rows.map((r) => r.ok)).toEqual([true, false])
  })
})
