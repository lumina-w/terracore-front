import { describe, it, expect } from 'vitest'
import {
  IMPORT_HEADERS,
  exampleRowsForOperation,
  parseProduccionCsv,
} from '@/features/produccion/produccionCsv'
import { prodImportSpecs } from '@/features/produccion/importSpecs'
import { MONEY_RULE } from '@/components/shared/importCommon'

const HEADER = IMPORT_HEADERS.join(',')
const ROW = '2026-05-01,Leche,180,L,,,4,,,0,3200'
const ONE = [{ id: 'f-1', name: 'Finca norte' }]
const TWO = [...ONE, { id: 'f-2', name: 'Finca sur' }]

const parse = (text: string, facilities = ONE) => parseProduccionCsv(text, [], facilities)

describe('Producción import parser', () => {
  it('keeps the columns in the order of the table on screen, with no ID column', () => {
    expect([...IMPORT_HEADERS]).toEqual([
      'Fecha',
      'Producto',
      'Cantidad',
      'Unidad',
      'Responsable',
      'Insumos',
      'Horas',
      'Sede',
      'Notas',
      'Costo',
      'PrecioVenta',
    ])
    expect(IMPORT_HEADERS).not.toContain('Código')
    for (const r of exampleRowsForOperation('mixta')) expect(r).toHaveLength(IMPORT_HEADERS.length)
    const specs = prodImportSpecs(['Leche'], exampleRowsForOperation('mixta'))
    expect(specs.map((s) => s.col)).toEqual([...IMPORT_HEADERS])
  })

  it('returns one preview row per line with its cells in header order', () => {
    const out = parse(`${HEADER}\n2026-05-01,leche,180,L,,,4,Finca norte,Ordeño,0,3200`)
    expect(out.errors).toEqual([])
    expect(out.rows[0]).toMatchObject({ line: 2, ok: true })
    expect(out.rows[0].cells).toEqual([
      '2026-05-01',
      'leche',
      '180',
      'L',
      '',
      '',
      '4',
      'Finca norte',
      'Ordeño',
      '0',
      '3200',
    ])
    expect(out.rows[0].data).toMatchObject({ producto: 'Leche', facility: 'f-1', notas: 'Ordeño' })
  })

  it('reads columns by name in any order, and reads past an ID / Código / Lote column', () => {
    for (const idHeader of ['ID', 'Código', 'Codigo', 'Lote']) {
      const out = parse(
        `${idHeader},PrecioVenta,Costo,Horas,Unidad,Cantidad,Producto,Fecha\nX-1,3200,0,4,L,180,Leche,2026-05-01`,
      )
      expect(out.errors, idHeader).toEqual([])
      expect(out.rows[0].ok, idHeader).toBe(true)
      expect(out.rows[0].data).toMatchObject({ id: '', cantidad: 180, sale_price: 3200 })
    }
  })

  it('matches headers through the shared canonical form (case, accents, spaces, underscores)', () => {
    const out = parse(
      'fecha,PRODUCTO,cantidad,unidad,horas,costo,Precio_venta\n2026-05-01,Leche,1,L,1,0,0',
    )
    expect(out.errors).toEqual([])
    expect(out.rows[0].ok).toBe(true)
  })

  describe('money columns (shared rule)', () => {
    const withMoney = (costo: string, precio: string) =>
      parse(`${HEADER}\n2026-05-01,Leche,180,L,,,4,,,${costo},${precio}`).rows[0]

    it('accepts integers and up to 2 decimals with a dot, 0 included', () => {
      expect(withMoney('0', '0').data).toMatchObject({ costo: 0, sale_price: 0 })
      expect(withMoney('1500.5', '3200.25').data).toMatchObject({
        costo: 1500.5,
        sale_price: 3200.25,
      })
    })

    it('refuses thousands separators, commas, $ and negatives with the shared rule text', () => {
      for (const bad of ['1.500.000', '"1500,5"', '$100', '-1', '1.234']) {
        const row = withMoney(bad, '0')
        expect(row.ok, bad).toBe(false)
        expect(row.error, bad).toContain(MONEY_RULE)
      }
    })

    it('reports an empty PrecioVenta with its own meaning', () => {
      expect(withMoney('', '0').error).toContain('Columna Costo: vacío (requerido)')
      expect(withMoney('0', '').error).toContain('Escribe 0 si no se vende')
    })

    it('the spec of both columns shows the shared rule', () => {
      const specs = prodImportSpecs(['Leche'], [])
      expect(specs.find((s) => s.col === 'Costo')?.note).toBe(MONEY_RULE)
      const precio = specs.find((s) => s.col === 'PrecioVenta')?.note as string
      expect(precio).toContain('Escribe 0 si no se vende')
      expect(precio).not.toContain('si no tuvo costo')
    })
  })

  describe('Sede (Animales rule)', () => {
    const withSede = (sede: string, facilities = ONE) =>
      parse(`${HEADER}\n2026-05-01,Leche,180,L,,,4,${sede},,0,0`, facilities).rows[0]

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

    it('refuses a name that is not registered, listing the registered ones', () => {
      expect(withSede('Otra', TWO).error).toContain(
        'Columna Sede: "Otra" no es una sede registrada. Sedes registradas: Finca norte, Finca sur',
      )
    })
  })

  it('keeps Notas optional up to 500 characters', () => {
    const ok = parse(`${HEADER}\n${ROW}`).rows[0]
    expect(ok.ok).toBe(true)
    const long = parse(`${HEADER}\n2026-05-01,Leche,180,L,,,4,,${'a'.repeat(501)},0,0`).rows[0]
    expect(long.error).toContain('Columna Notas: más de 500 caracteres')
  })
})
