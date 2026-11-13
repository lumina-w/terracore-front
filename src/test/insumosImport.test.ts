import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/db', async () => (await import('./fakeDexie')).fakeDbModule())

import { insumoCsvTemplate, parseInsumosCsv } from '@/features/insumos/insumosImport'
import { INSUMO_CSV_COLS, insumoImportSpecs } from '@/features/insumos/importSpecs'
import { csvEscape } from '@/lib/csv'

const HEADER = INSUMO_CSV_COLS.join(',')
/** The headers of the files exported before the column rename. */
const OLD_HEADER =
  'ID,Nombre,Categoria,Cantidad,Unidad,Minimo,Proveedor,Ubicación,UltimaCompra,CostoUnitario,Notas,Sede'
const ONE = [{ id: 'fac-1', name: 'Bodega Principal', is_active: true }]
const TWO = [...ONE, { id: 'fac-2', name: 'Corral 2', is_active: true }]
const TODAY = '2026-11-12'

function row(over: Partial<Record<(typeof INSUMO_CSV_COLS)[number], string>> = {}): string {
  const base: Record<(typeof INSUMO_CSV_COLS)[number], string> = {
    ID: 'SUP-010',
    Nombre: 'Sal mineralizada',
    Tipo: 'Suplementos',
    Cantidad: '100',
    Unidad: 'kg',
    Mínimo: '20',
    Proveedor: 'Solla',
    Ubicación: 'Bodega 1',
    'Última compra': '2025-01-01',
    'Costo unit.': '5000',
    Notas: '',
    Sede: '',
    ...over,
  }
  return INSUMO_CSV_COLS.map((c) => csvEscape(base[c])).join(',')
}

const parse = (lines: string[], facilities = ONE, header = HEADER) =>
  parseInsumosCsv([header, ...lines].join('\n'), { facilities, today: TODAY })

describe('Insumos import: column order', () => {
  it('template, spec table and preview follow the Insumos table', () => {
    const expected = [
      'ID',
      'Nombre',
      'Tipo',
      'Proveedor',
      'Cantidad',
      'Unidad',
      'Mínimo',
      'Ubicación',
      'Sede',
      'Última compra',
      'Costo unit.',
      'Notas',
    ]
    expect([...INSUMO_CSV_COLS]).toEqual(expected)
    expect(insumoImportSpecs(undefined, ['Bodega Principal']).map((s) => s.col)).toEqual(expected)
    const tpl = insumoCsvTemplate(['Bodega Principal'])
    expect([...tpl.headers]).toEqual(expected)
    expect(tpl.rows[0]).toHaveLength(expected.length)
    expect(tpl.rows[0][expected.indexOf('Sede')]).toBe('Bodega Principal')
    // The template's example row is itself importable.
    const res = parseInsumosCsv([tpl.headers.join(','), tpl.rows[0].join(',')].join('\n'), {
      facilities: ONE,
      today: TODAY,
    })
    expect(res.rows[0].ok).toBe(true)
    expect(res.rows[0].cells).toHaveLength(expected.length)
    expect(insumoImportSpecs().some((s) => s.col === 'Código')).toBe(false)
  })
})

describe('Insumos import: headers', () => {
  it('reads a "Código" header as ID and the old "Nota" header as Notas', () => {
    const header = HEADER.replace('ID', 'Código').replace('Notas', 'Nota')
    const res = parse([row({ ID: 'SUP-021', Notas: 'Buena' })], ONE, header)
    expect(res.errors).toEqual([])
    expect(res.rows[0].ok).toBe(true)
    expect(res.rows[0].data?.id).toBe('SUP-021')
    expect(res.rows[0].data?.nota).toBe('Buena')
  })

  it('still reads a file with the old headers (Categoria, Minimo, UltimaCompra...)', () => {
    const line = 'SUP-030,Sal,Suplementos,100,kg,20,Solla,Bodega 1,2025-01-01,5000,,'
    const res = parse([line], ONE, OLD_HEADER)
    expect(res.errors).toEqual([])
    expect(res.rows[0].ok).toBe(true)
    expect(res.rows[0].data?.categoria).toBe('Suplementos')
  })

  it('reports missing required columns', () => {
    const res = parseInsumosCsv('Nombre\nSal', { today: TODAY })
    expect(res.errors).toContain("Falta columna 'Costo unit.'.")
    expect(res.errors).toContain("Falta columna 'Tipo'.")
    expect(res.errors).toContain("Falta columna 'ID'.")
  })
})

describe('Insumos import: Costo unit. money rule', () => {
  it('accepts 0 and up to 2 decimals', () => {
    const res = parse([
      row({ 'Costo unit.': '0' }),
      row({ ID: 'SUP-011', 'Costo unit.': '1500.5' }),
    ])
    expect(res.rows.map((r) => r.ok)).toEqual([true, true])
    expect(res.rows[0].data?.unit_cost).toBe(0)
    expect(res.rows[1].data?.unit_cost).toBe(1500.5)
  })

  it.each(['1.500', '$5000', '5,000', '-1', '1.555'])('refuses "%s"', (v) => {
    const r = parse([row({ 'Costo unit.': v })]).rows[0]
    expect(r.ok).toBe(false)
    expect(r.error).toContain('Columna Costo unit.')
  })

  it('reports an empty cost as required', () => {
    const r = parse([row({ 'Costo unit.': '' })]).rows[0]
    expect(r.ok).toBe(false)
    expect(r.error).toContain('vacío (requerido)')
  })
})

describe('Insumos import: Sede rule', () => {
  it('matches a registered name ignoring case and accents', () => {
    const r = parse([row({ Sede: 'bodega PRINCIPAL' })], TWO).rows[0]
    expect(r.ok).toBe(true)
    expect(r.data?.facility).toBe('fac-1')
    expect(r.cells[INSUMO_CSV_COLS.indexOf('Sede')]).toBe('Bodega Principal')
  })

  it('refuses a name that is not registered and lists the registered ones', () => {
    const r = parse([row({ Sede: 'Sede Fantasma' })], TWO).rows[0]
    expect(r.ok).toBe(false)
    expect(r.error).toContain('"Sede Fantasma" no es una sede registrada')
    expect(r.error).toContain('Bodega Principal, Corral 2')
  })

  it('leaves a blank Sede for the active facility when there is only one', () => {
    const r = parse([row({ Sede: '' })], ONE).rows[0]
    expect(r.ok).toBe(true)
    expect(r.data?.facility).toBeUndefined()
  })

  it('requires the Sede when there is more than one active facility', () => {
    const r = parse([row({ Sede: '' })], TWO).rows[0]
    expect(r.ok).toBe(false)
    expect(r.error).toContain('Columna Sede: vacía')
    const inactive = [ONE[0], { ...TWO[1], is_active: false }]
    expect(parse([row({ Sede: '' })], inactive).rows[0].ok).toBe(true)
  })
})

describe('Insumos import: ID by type', () => {
  it('requires the ID, PREFIJO-NNN with the prefix of its Tipo, unique', () => {
    const res = parseInsumosCsv(
      [
        HEADER,
        row({ ID: '' }),
        row({ ID: 'SUP-1' }),
        row({ ID: 'INS-001' }),
        row({ ID: 'VAC-001' }),
        row({ ID: 'SUP-500' }),
        row({ ID: 'SUP-500' }),
        row({ ID: 'SUP-001' }),
        row({ ID: 'VAC-002', Tipo: 'Vacuna' }),
      ].join('\n'),
      { existingIds: ['SUP-001'], facilities: ONE, today: TODAY },
    )
    const [blank, badFormat, oldPrefix, wrongType, first, dup, existing, vaccine] = res.rows
    expect(blank.error).toContain('Columna ID: vacío, requerido')
    expect(badFormat.error).toContain('debe ser PREFIJO-NNN')
    expect(oldPrefix.error).toContain('esperado "SUP"')
    expect(wrongType.error).toContain('no corresponde al tipo "Suplementos"')
    expect(first.ok).toBe(true)
    expect(dup.error).toContain('duplicado')
    expect(existing.error).toContain('duplicado')
    expect(vaccine.ok).toBe(true)
  })

  it('lists one prefix per type in the ID rule and marks the column required', () => {
    const id = insumoImportSpecs().find((s) => s.col === 'ID')
    expect(id?.required).toBe(true)
    expect(id?.ex).toBe('FOR-001')
  })
})

describe('Insumos import: row rules kept from the old modal', () => {
  it('checks type, unit, quantities and date', () => {
    const res = parseInsumosCsv(
      [
        HEADER,
        row({ ID: 'SUP-100', Tipo: 'Juguetes' }),
        row({ ID: 'SUP-101', Unidad: 'litros' }),
        row({ ID: 'SUP-106', Ubicación: '' }),
        row({ ID: 'SUP-102', Cantidad: '1.500' }),
        row({ ID: 'SUP-103', 'Última compra': '2027-01-01' }),
        row({ ID: 'SUP-104', 'Última compra': '01/01/2025' }),
        row({ ID: 'SUP-105', Unidad: 'KG', Cantidad: '0,5' }),
      ].join('\n'),
      { facilities: ONE, today: TODAY },
    )
    const [tipo, unit, noLocation, qty, future, fmt, ok] = res.rows
    expect(noLocation.error).toContain('Columna Ubicación: vacío, requerido')
    expect(tipo.error).toContain('Columna Tipo: "Juguetes" no reconocido')
    expect(unit.error).toContain('Columna Unidad: "litros" no reconocida')
    expect(qty.error).toContain('Columna Cantidad')
    expect(future.error).toContain('es fecha futura')
    expect(fmt.error).toContain('debe ser YYYY-MM-DD')
    expect(ok.ok).toBe(true)
    expect(ok.data?.unidad).toBe('kg')
    expect(ok.data?.cantidad).toBe(0.5)
    expect(ok.data?.ubicacion).toBe('Bodega 1')
    expect(res.rows.map((r) => r.line)).toEqual([2, 3, 4, 5, 6, 7, 8])
  })

  it('caps Notas at 500 characters', () => {
    expect(parse([row({ Notas: 'a'.repeat(501) })]).rows[0].error).toContain('máximo 500')
  })
})

describe('Insumos import: stock with no purchase on record', () => {
  it('takes a row without Proveedor or Última compra', () => {
    const { rows } = parse([row({ Proveedor: '', 'Última compra': '' })])
    expect(rows[0].ok).toBe(true)
    expect(rows[0].data).toMatchObject({ proveedor: '', ultimaCompra: '' })
  })

  it('still checks a date that is written', () => {
    expect(parse([row({ 'Última compra': '01/02/2025' })]).rows[0].error).toContain(
      'debe ser YYYY-MM-DD',
    )
  })
})
