import { describe, it, expect } from 'vitest'
import {
  animalTypeItem,
  cropTypeItem,
  productionTypeItem,
  supplyTypeItem,
} from '@/components/molecules/type-items'
import { productionKpiProducts } from '@/features/dashboard/productionUnitsKpi'

describe('type chips', () => {
  it('give every kind of record the icon and colours of its type', () => {
    for (const item of [
      animalTypeItem('bovino', 1),
      cropTypeItem('cereales', 1),
      supplyTypeItem('Alimento', 1),
      productionTypeItem('leche', 'Leche', '10 L'),
    ]) {
      expect(item.icon).toBeTruthy()
      expect(item.chipClass).toMatch(/^bg-(animal|crop|supply)-/)
      expect(item.barClass).toMatch(/-foreground$/)
    }
  })

  it('colours a production line by its type, an old type by the one it became', () => {
    expect(productionTypeItem('leche', 'Leche', '').chipClass).toBe(
      'bg-animal-ovino text-animal-ovino-foreground',
    )
    expect(productionTypeItem('huevo', 'Huevos', '').chipClass).toBe(
      productionTypeItem('huevos', 'Huevos', '').chipClass,
    )
    expect(productionTypeItem('nada', 'Nada', '').chipClass).toBe(
      productionTypeItem('otro', 'Otro', '').chipClass,
    )
  })

  it('carries the production type of each line of the month', () => {
    const rows = productionKpiProducts(
      [
        { date: '2026-11-02', product_type: 'huevos', quantity: 30, unit: 'unidades' },
        { date: '2026-11-03', product_type: 'leche', quantity: 100, unit: 'L' },
      ],
      '2026-11-14',
    )
    expect(rows.map((r) => r.type)).toEqual(['leche', 'huevos'])
  })
})
