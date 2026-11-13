import { describe, expect, it } from 'vitest'
import { productOptionsFor } from '@/features/produccion/productOptions'

describe('productOptionsFor', () => {
  it('offers what the animals yield', () => {
    expect(productOptionsFor(['bovino'], [], [])).toEqual(['Leche', 'Carne', 'Queso'])
    expect(productOptionsFor(['avicola'], [], [])).toEqual(['Huevos', 'Carne'])
  })

  it('merges animals and crops without duplicates, in the form order', () => {
    expect(productOptionsFor(['avicola', 'porcino'], ['bebidas', 'frutales'], [])).toEqual([
      'Huevos',
      'Cultivo',
      'Carne',
      'Frutas',
      'Café',
    ])
  })

  it('keeps products already recorded even with no animal or crop behind them', () => {
    expect(productOptionsFor([], [], ['Miel', 'Miel', ''])).toEqual(['Miel'])
  })

  it('is empty for a tenant with nothing yet', () => {
    expect(productOptionsFor([], [], [])).toEqual([])
  })
})
