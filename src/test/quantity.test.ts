import { describe, it, expect } from 'vitest'
import {
  addQty,
  fmtQty,
  parseQuantityText,
  quantityFromClean,
  roundQty,
  toQtyString,
} from '@/lib/quantity'
import { parseImportRows } from '@/features/produccion/produccionCsv'

describe('quantities with up to three decimals', () => {
  it('adds without float drift', () => {
    expect(0.1 + 0.2).not.toBe(0.3)
    expect(addQty(0.1, 0.2)).toBe(0.3)
    expect(addQty(1.25, 0.5)).toBe(1.75)
    expect(roundQty(0.1255)).toBe(0.126)
  })

  it('shows up to 3 decimals, es-CO, without trailing zeros', () => {
    expect(fmtQty(0.5)).toBe('0,5')
    expect(fmtQty(1.25)).toBe('1,25')
    expect(fmtQty(1.2)).toBe('1,2')
    expect(fmtQty(0.30000000000000004)).toBe('0,3')
    expect(fmtQty(1500)).toBe('1.500')
    expect(fmtQty(0.125)).toBe('0,125')
    expect(fmtQty(null)).toBe('-')
  })

  it('sends a plain point string', () => {
    expect(toQtyString(1.25)).toBe('1.25')
    expect(toQtyString(0.5)).toBe('0.5')
    expect(toQtyString(180)).toBe('180')
  })

  it('reads the clean value of a NumberInput', () => {
    expect(quantityFromClean('0.5')).toBe(0.5)
    expect(quantityFromClean('1.125')).toBe(1.125)
    expect(quantityFromClean('1.')).toBe(1)
    expect(quantityFromClean('1.1234')).toBeNull()
    expect(quantityFromClean('')).toBeNull()
    expect(quantityFromClean('abc')).toBeNull()
  })

  it('reads hand-written cells, comma or point', () => {
    expect(parseQuantityText('0,5')).toBe(0.5)
    expect(parseQuantityText('1,25')).toBe(1.25)
    expect(parseQuantityText('1.25')).toBe(1.25)
    expect(parseQuantityText('0,125')).toBe(0.125)
    expect(parseQuantityText('0.125')).toBe(0.125)
    expect(parseQuantityText('1.500.000')).toBe(1500000)
    expect(parseQuantityText('1.500,25')).toBe(1500.25)
    expect(parseQuantityText('1500')).toBe(1500)
    // 1.500 is fifteen hundred in es-CO and 1.5 elsewhere: asked, not guessed.
    expect(parseQuantityText('1.500')).toBeNull()
    expect(parseQuantityText('1,2345')).toBeNull()
    expect(parseQuantityText('abc')).toBeNull()
  })
})

describe('production CSV quantities', () => {
  it('accepts fractional batch and supply quantities', () => {
    const rows = [
      [
        ...[
          'Nombre',
          'Tipo',
          'Producto',
          'Ubicación',
          'Animales',
          'Fecha de producción',
          'Cantidad',
        ],
        ...['Unidad', 'Horas', 'Costo extra', 'Precio de venta', 'Insumos'],
      ],
      [
        ...['Ordeño', 'Leche', 'Leche entera', 'Sala', 'Lola', '2026-10-01', '0,5'],
        ...['L', '2', '0', '0', 'Concentrado 1,25 kg'],
      ],
    ]
    const out = parseImportRows(rows, [], [], {
      animals: [{ id: 'a-1', code: 'BOV-001', name: 'Lola' }],
      crops: [],
    })
    expect(out.errors).toEqual([])
    expect(out.invalid).toEqual([])
    expect(out.valid[0]).toMatchObject({
      cantidad: 0.5,
      suppliesUsed: [{ name: 'Concentrado', quantity: 1.25, unit: 'kg' }],
    })
  })
})
