import { describe, it, expect } from 'vitest'
import { parseAnimalesCsv } from '@/features/animales/animalesCsv'
import { parseHerramientasCsv } from '@/features/herramientas/herramientasImport'
import { parseInsumosCsv } from '@/features/insumos/insumosImport'
import { importCol, parseProduccionRows } from '@/features/produccion/produccionCsv'

// The columns now carry their full names (Precio de adquisición, Costo de compra),
// and a file saved with the short names from before still imports.

const missing = (errors: string[]) => errors.filter((e) => e.startsWith('Falta columna'))
const file = (header: string) => `${header}\n${header.replace(/[^,]/g, '')}`

describe('CSV files with the short column names of before', () => {
  it('Animales reads Nacimiento, Precio adq. and Fecha adq.', () => {
    const { errors } = parseAnimalesCsv(
      file(
        'ID,Nombre,Tipo,Raza,Sexo,Finalidad,Nacimiento,Peso,Precio adq.,Fecha adq.,Salud,Ubicación',
      ),
      { existingIds: [], facilities: [] },
    )
    expect(missing(errors)).toEqual([])
  })

  it('Herramientas reads Último mant., Costo compra and Costo mant.', () => {
    const { errors } = parseHerramientasCsv(
      file('ID,Nombre,Condición,Último mant.,Costo compra,Costo mant.'),
    )
    expect(missing(errors)).toEqual([])
  })

  it('Insumos reads Costo unit.', () => {
    const { errors } = parseInsumosCsv(
      file('ID,Nombre,Tipo,Cantidad,Unidad,Mínimo,Ubicación,Costo unit.'),
    )
    expect(missing(errors)).toEqual([])
  })

  it('Producción reads Fecha prod. and Precio venta', () => {
    const res = parseProduccionRows(
      [
        ['Fecha prod.', 'Precio venta'],
        ['2026-05-01', '3200'],
      ],
      [],
    )
    const cells = res.rows[0]?.cells ?? []
    expect(cells[importCol('Fecha de producción')]).toBe('2026-05-01')
    expect(cells[importCol('Precio de venta')]).toBe('3200')
  })
})
