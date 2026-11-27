import { describe, expect, it } from 'vitest'
import { deriveCsvOrder, orderByFieldKeys, orderFormFields } from '@/lib/fieldOrder'
import { ANIMAL_CSV_COLS, ANIMAL_FIELD_ORDER } from '@/features/animales/importSpecs'
import { CROP_FIELD_ORDER, CSV_HEADERS } from '@/features/cultivos/cultivosCsv'
import { INSUMO_CSV_COLS, INSUMO_FIELD_ORDER } from '@/features/insumos/importSpecs'
import { TOOL_FIELD_ORDER, TOOL_IMPORT_HEADERS } from '@/features/herramientas/importSpecs'
import { IMPORT_HEADERS, PROD_FIELD_ORDER } from '@/features/produccion/produccionCsv'
import { VAC_COLUMNS, VAC_FIELD_ORDER } from '@/features/salud-animal/importSpecs'

describe('fieldOrder helpers', () => {
  it('orders items by canonical field keys regardless of count or input order', () => {
    const order = ['id', 'name', 'sede', 'notes', 'acciones'] as const
    const items = [
      { key: 'notes', label: 'Notas' },
      { key: 'acciones', label: 'Acciones' },
      { key: 'extra', label: 'Extra' },
      { key: 'name', label: 'Nombre' },
      { key: 'id', label: 'ID' },
    ]
    expect(orderByFieldKeys(items, order, (i) => i.key).map((i) => i.key)).toEqual([
      'id',
      'name',
      'notes',
      'acciones',
      'extra',
    ])
  })

  it('derives CSV column order from table field order, expanding multi-column keys', () => {
    const order = ['id', 'cantidad', 'computed', 'sede', 'notas'] as const
    expect(
      deriveCsvOrder(
        order,
        {
          id: 'ID',
          cantidad: ['Cantidad', 'Unidad'],
          sede: 'Sede',
          notas: 'Notas',
        },
        ['ExtraCol'],
      ),
    ).toEqual(['ID', 'Cantidad', 'Unidad', 'Sede', 'Notas', 'ExtraCol'])
  })

  it('orders form fields in table order and skips falsy/conditional entries', () => {
    const order = ['id', 'name', 'conditional', 'sede', 'notas'] as const
    const result = orderFormFields(order, {
      notas: 'N',
      id: 'I',
      conditional: null,
      sede: 'S',
      name: 'Nm',
    })
    expect(result).toEqual(['I', 'Nm', 'S', 'N'])
  })

  it('places sede before ubicacion/location in forms without changing table or CSV order', () => {
    const order = ['id', 'ubicacion', 'sede', 'notas'] as const
    expect(
      orderFormFields(order, {
        id: 'I',
        ubicacion: 'U',
        sede: 'S',
        notas: 'N',
      }),
    ).toEqual(['I', 'S', 'U', 'N'])

    const cropOrder = ['code', 'location', 'sede', 'note'] as const
    expect(
      orderFormFields(cropOrder, {
        code: 'C',
        location: 'L',
        sede: 'S',
        note: 'N',
      }),
    ).toEqual(['C', 'S', 'L', 'N'])

    // Table and CSV order remain unchanged
    expect(
      orderByFieldKeys(
        [{ key: 'id' }, { key: 'sede' }, { key: 'ubicacion' }],
        order,
        (x) => x.key,
      ).map((x) => x.key),
    ).toEqual(['id', 'ubicacion', 'sede'])
    expect(
      deriveCsvOrder(order, { id: 'ID', ubicacion: 'Ubicación', sede: 'Sede', notas: 'Notas' }),
    ).toEqual(['ID', 'Ubicación', 'Sede', 'Notas'])
  })
})

describe('module CSV headers follow canonical table field order', () => {
  it('defines canonical field orders for all 6 modules', () => {
    expect(ANIMAL_FIELD_ORDER.length).toBeGreaterThan(0)
    expect(CROP_FIELD_ORDER.length).toBeGreaterThan(0)
    expect(INSUMO_FIELD_ORDER.length).toBeGreaterThan(0)
    expect(TOOL_FIELD_ORDER.length).toBeGreaterThan(0)
    expect(PROD_FIELD_ORDER.length).toBeGreaterThan(0)
    expect(VAC_FIELD_ORDER.length).toBeGreaterThan(0)
  })

  it('derives non-empty CSV headers matching each module order', () => {
    expect(ANIMAL_CSV_COLS[0]).toBe('Identificador único')
    expect(CSV_HEADERS[0]).toBe('Identificador único')
    expect(INSUMO_CSV_COLS[0]).toBe('Identificador único')
    expect(TOOL_IMPORT_HEADERS[0]).toBe('Identificador único')
    expect(IMPORT_HEADERS[0]).toBe('Identificador único')
    expect(VAC_COLUMNS[0]).toBe('Animal (nombre e identificador)')
  })
})
