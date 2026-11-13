import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/db', async () => (await import('./fakeDexie')).fakeDbModule())

import { insumoCsvTemplate, parseInsumosCsv } from '@/features/insumos/insumosImport'
import { INSUMO_CSV_COLS, insumoImportSpecs } from '@/features/insumos/importSpecs'
import { csvEscape } from '@/lib/csv'

const HEADER =
  'ID,Nombre,Categoria,Cantidad,Unidad,Minimo,Proveedor,UltimaCompra,CostoUnitario,Notas,Sede'
const ONE = [{ id: 'fac-1', name: 'Bodega Principal', is_active: true }]
const TWO = [...ONE, { id: 'fac-2', name: 'Corral 2', is_active: true }]
const TODAY = '2026-11-12'

function row(over: Partial<Record<(typeof INSUMO_CSV_COLS)[number], string>> = {}): string {
  const base: Record<(typeof INSUMO_CSV_COLS)[number], string> = {
    ID: 'INS-010',
    Nombre: 'Sal mineralizada',
    Categoria: 'Suplementos',
    Cantidad: '100',
    Unidad: 'kg',
    Minimo: '20',
    Proveedor: 'Solla',
    UltimaCompra: '2025-01-01',
    CostoUnitario: '5000',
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
      'Categoria',
      'Cantidad',
      'Unidad',
      'Minimo',
      'Proveedor',
      'UltimaCompra',
      'CostoUnitario',
      'Notas',
      'Sede',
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
    const res = parse([row({ ID: 'INS-021', Notas: 'Buena' })], ONE, header)
    expect(res.errors).toEqual([])
    expect(res.rows[0].ok).toBe(true)
    expect(res.rows[0].data?.id).toBe('INS-021')
    expect(res.rows[0].data?.nota).toBe('Buena')
  })

  it('reports missing required columns', () => {
    const res = parseInsumosCsv('Nombre\nSal', { today: TODAY })
    expect(res.errors).toContain("Falta columna 'CostoUnitario'.")
    expect(res.errors).toContain("Falta columna 'ID'.")
  })
})

describe('Insumos import: CostoUnitario money rule', () => {
  it('accepts 0 and up to 2 decimals', () => {
    const res = parse([
      row({ CostoUnitario: '0' }),
      row({ ID: 'INS-011', CostoUnitario: '1500.5' }),
    ])
    expect(res.rows.map((r) => r.ok)).toEqual([true, true])
    expect(res.rows[0].data?.unit_cost).toBe(0)
    expect(res.rows[1].data?.unit_cost).toBe(1500.5)
  })

  it.each(['1.500', '$5000', '5,000', '-1', '1.555'])('refuses "%s"', (v) => {
    const r = parse([row({ CostoUnitario: v })]).rows[0]
    expect(r.ok).toBe(false)
    expect(r.error).toContain('Columna CostoUnitario')
  })

  it('reports an empty cost as required', () => {
    const r = parse([row({ CostoUnitario: '' })]).rows[0]
    expect(r.ok).toBe(false)
    expect(r.error).toContain('vacío (requerido)')
  })
})

describe('Insumos import: Sede rule', () => {
  it('matches a registered name ignoring case and accents', () => {
    const r = parse([row({ Sede: 'bodega PRINCIPAL' })], TWO).rows[0]
    expect(r.ok).toBe(true)
    expect(r.data?.facility).toBe('fac-1')
    expect(r.cells.at(-1)).toBe('Bodega Principal')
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

describe('Insumos import: row rules kept from the old modal', () => {
  it('checks ID format and duplicates, category, unit, quantities and date', () => {
    const res = parseInsumosCsv(
      [
        HEADER,
        row({ ID: 'INS-1' }),
        row({ ID: 'INS-500' }),
        row({ ID: 'INS-500' }),
        row({ ID: 'INS-001' }),
        row({ ID: '', Categoria: 'Juguetes' }),
        row({ ID: '', Unidad: 'litros' }),
        row({ ID: '', Cantidad: '1.500' }),
        row({ ID: '', UltimaCompra: '2027-01-01' }),
        row({ ID: '', UltimaCompra: '01/01/2025' }),
        row({ ID: '', Unidad: 'KG', Cantidad: '0,5' }),
      ].join('\n'),
      { existingIds: ['INS-001'], facilities: ONE, today: TODAY },
    )
    const [badId, first, dup, existing, cat, unit, qty, future, fmt, ok] = res.rows
    expect(badId.error).toContain('debe ser INS-NNN')
    expect(first.ok).toBe(true)
    expect(dup.error).toContain('ya existe o está duplicado')
    expect(existing.error).toContain('ya existe o está duplicado')
    expect(cat.error).toContain('Categoría "Juguetes" no reconocida')
    expect(unit.error).toContain('Columna Unidad: "litros" no reconocida')
    expect(qty.error).toContain('Columna Cantidad')
    expect(future.error).toContain('es fecha futura')
    expect(fmt.error).toContain('debe ser YYYY-MM-DD')
    expect(ok.ok).toBe(true)
    expect(ok.data?.unidad).toBe('kg')
    expect(ok.data?.cantidad).toBe(0.5)
    expect(res.rows.map((r) => r.line)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
  })

  it('caps Notas at 500 characters', () => {
    expect(parse([row({ Notas: 'a'.repeat(501) })]).rows[0].error).toContain('máximo 500')
  })
})
