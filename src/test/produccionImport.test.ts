import { describe, it, expect } from 'vitest'
import {
  IMPORT_HEADERS,
  exampleRowsForOperation,
  parseProduccionCsv,
} from '@/features/produccion/produccionCsv'
import { prodImportSpecs } from '@/features/produccion/importSpecs'
import { MONEY_RULE } from '@/components/shared/importCommon'

const HEADER = IMPORT_HEADERS.join(',')
type Cells = Partial<Record<(typeof IMPORT_HEADERS)[number], string>>
const BASE: Cells = {
  Nombre: 'Ordeño',
  Tipo: 'Leche',
  Producto: 'Leche cruda de vaca',
  'Fecha prod.': '2026-05-01',
  Animales: 'BOV-001, BOV-002',
  Ubicación: 'Sala',
  Cantidad: '180',
  Unidad: 'L',
  'Costo extra': '0',
  'Precio venta': '3200',
  Horas: '4',
}
/** A file line in `IMPORT_HEADERS` order, `BASE` plus the cells given. */
const line = (over: Cells = {}) =>
  IMPORT_HEADERS.map((h) => ({ ...BASE, ...over })[h] ?? '')
    .join(',')
    .replace('BOV-001, BOV-002', '"BOV-001, BOV-002"')
const ROW = line()
const ONE = [{ id: 'f-1', name: 'Finca norte' }]
const TWO = [...ONE, { id: 'f-2', name: 'Finca sur' }]
const ORIGINS = {
  animals: [
    { id: 'a-1', code: 'BOV-001' },
    { id: 'a-2', code: 'BOV-002' },
  ],
  crops: [{ id: 'c-1', code: 'BEB-001', location: 'Ladera norte', facility: 'f-1' }],
}

const parse = (text: string, facilities = ONE) => parseProduccionCsv(text, [], facilities, ORIGINS)

describe('Producción import parser', () => {
  it('keeps the columns in the order of the table on screen, with no ID column', () => {
    expect([...IMPORT_HEADERS]).toEqual([
      'Nombre',
      'Rama',
      'Tipo',
      'Producto',
      'Fecha prod.',
      'Animales',
      'Ciclo',
      'Ubicación',
      'Sede',
      'Cantidad',
      'Unidad',
      'Área cosechada',
      'Insumos',
      'Costo extra',
      'Precio venta',
      'Responsable',
      'Horas',
      'Notas',
    ])
    for (const r of exampleRowsForOperation('mixta')) expect(r).toHaveLength(IMPORT_HEADERS.length)
    const specs = prodImportSpecs(['Leche'], exampleRowsForOperation('mixta'))
    expect(specs.map((s) => s.col)).toEqual([...IMPORT_HEADERS])
  })

  it('links a livestock row to its animals by code', () => {
    const out = parse(`${HEADER}\n${line({ Sede: 'Finca norte', Notas: 'Nota' })}`)
    expect(out.errors).toEqual([])
    expect(out.rows[0]).toMatchObject({ line: 2, ok: true })
    expect(out.rows[0].data).toMatchObject({
      rama: 'pecuaria',
      tipo: 'leche',
      producto: 'Leche',
      productoNombre: 'Leche cruda de vaca',
      animales: ['a-1', 'a-2'],
      crop: null,
      ubicacion: 'Sala',
      facility: 'f-1',
      notas: 'Nota',
    })
  })

  it('refuses an unknown animal and a livestock row with none', () => {
    expect(parse(`${HEADER}\n${line({ Animales: 'BOV-999' })}`).rows[0].error).toContain(
      'Animales: BOV-999 no está registrado',
    )
    expect(parse(`${HEADER}\n${line({ Animales: '' })}`).rows[0].error).toContain('Animales vacío')
  })

  it('lets bee products in without animals', () => {
    const row = parse(
      `${HEADER}\n${line({ Tipo: 'Productos apícolas', Producto: 'Miel', Animales: '', Unidad: 'kg' })}`,
    ).rows[0]
    expect(row.ok).toBe(true)
    expect(row.data).toMatchObject({ tipo: 'apicolas', animales: [] })
  })

  it('takes the location from the crop cycle of an agricultural row', () => {
    const row = parse(
      `${HEADER}\n${line({
        Tipo: 'Café y cacao',
        Producto: 'Café pergamino seco',
        Animales: '',
        Ciclo: 'beb-001',
        Ubicación: '',
        'Área cosechada': '"1,5"',
        Unidad: 'kg',
      })}`,
    ).rows[0]
    expect(row.ok).toBe(true)
    expect(row.data).toMatchObject({
      rama: 'agricola',
      crop: 'c-1',
      ubicacion: 'Ladera norte',
      area: 1.5,
    })
  })

  it('needs the cycle of an agricultural row and keeps the branch of the type', () => {
    expect(
      parse(`${HEADER}\n${line({ Tipo: 'Cereales', Animales: '', Unidad: 'kg' })}`).rows[0].error,
    ).toContain('Ciclo vacío')
    expect(parse(`${HEADER}\n${line({ Rama: 'Agrícola' })}`).rows[0].error).toContain(
      'no corresponde al tipo',
    )
    const otro = parse(
      `${HEADER}\n${line({ Tipo: 'Otro', Rama: 'Agrícola', Animales: '', Ciclo: 'BEB-001' })}`,
    ).rows[0]
    expect(otro.data).toMatchObject({ rama: 'agricola', tipo: 'otro' })
  })

  it('reads the older Costo prod. and Área headers', () => {
    const out = parse(
      `Nombre,Tipo,Producto,Fecha,Animales,Ubicación,Cantidad,Unidad,Costo prod.,PrecioVenta,Horas\nOrdeño,Leche,Leche,2026-05-01,BOV-001,Sala,1,L,500,0,1`,
    )
    expect(out.errors).toEqual([])
    expect(out.rows[0].data).toMatchObject({ costo: 500 })
  })

  describe('money columns (shared rule)', () => {
    const withMoney = (costo: string, precio: string) =>
      parse(`${HEADER}\n${line({ 'Costo extra': costo, 'Precio venta': precio })}`).rows[0]

    it('accepts integers and up to 2 decimals with a comma, 0 included', () => {
      expect(withMoney('0', '0').data).toMatchObject({ costo: 0, sale_price: 0 })
      expect(withMoney('"1500,5"', '"3200,25"').data).toMatchObject({
        costo: 1500.5,
        sale_price: 3200.25,
      })
    })

    it('refuses thousands separators, dots, $ and negatives with the shared rule text', () => {
      for (const bad of ['1.500.000', '1500.5', '$100', '-1', '1.234']) {
        const row = withMoney(bad, '0')
        expect(row.ok, bad).toBe(false)
        expect(row.error, bad).toContain(MONEY_RULE)
      }
    })

    it('reports an empty Precio venta with its own meaning', () => {
      expect(withMoney('', '0').error).toContain('Columna Costo extra: vacío (requerido)')
      expect(withMoney('0', '').error).toContain('Escribe 0 si no se vende')
    })

    it('the spec of both columns shows the shared rule', () => {
      const specs = prodImportSpecs(['Leche'], [])
      expect(specs.find((s) => s.col === 'Costo extra')?.rule?.format).toBe('0,00')
      expect(specs.find((s) => s.col === 'Precio venta')?.rule?.rules?.join(' ')).toContain(
        'Escribe 0 si no se vende',
      )
    })
  })

  describe('Sede (Animales rule)', () => {
    const withSede = (sede: string, facilities = ONE) =>
      parse(`${HEADER}\n${line({ Sede: sede })}`, facilities).rows[0]

    it('resolves a registered name to its id', () => {
      expect(withSede('Finca sur', TWO).data?.facility).toBe('f-2')
    })

    it('leaves it empty for the active facility when there is only one', () => {
      const row = withSede('')
      expect(row.ok).toBe(true)
      expect(row.data?.facility).toBeUndefined()
    })

    it('requires it with more than one active facility', () => {
      expect(withSede('', TWO).error).toContain('Columna Sede: vacía')
      const inactive = [ONE[0], { id: 'f-2', name: 'Vieja', is_active: false }]
      expect(withSede('', inactive).ok).toBe(true)
    })
  })

  it('keeps Notas optional up to 500 characters', () => {
    expect(parse(`${HEADER}\n${ROW}`).rows[0].ok).toBe(true)
    const long = parse(`${HEADER}\n${line({ Notas: 'a'.repeat(501) })}`).rows[0]
    expect(long.error).toContain('Columna Notas: más de 500 caracteres')
  })

  it('requires Nombre, Producto and Ubicación, and checks Área cosechada', () => {
    const row = parse(
      `${HEADER}\n${line({ Nombre: '', Producto: '', Ubicación: '', 'Área cosechada': '-2' })}`,
    ).rows[0]
    expect(row.ok).toBe(false)
    expect(row.error).toContain('Nombre vacío')
    expect(row.error).toContain('Producto vacío')
    expect(row.error).toContain('Ubicación vacía')
    expect(row.error).toContain('Área "-2" no es un número válido')
  })
})
