import { describe, expect, it } from 'vitest'
import { groupAnimals } from '@/components/dashboard/animalBreakdown'
import { buildProductionSeries, lastMonths } from '@/components/dashboard/productionSeries'

describe('groupAnimals', () => {
  const herd = [
    { type: 'bovino', sex: 'hembra', health_status: 'sano' },
    { type: 'bovino', sex: 'macho', health_status: 'en_tratamiento' },
    { type: 'ovino', sex: 'hembra', health_status: 'sano' },
    { type: 'ovino', sex: '', health_status: 'sano' },
  ]

  it('groups by type, sex or health, biggest first', () => {
    expect(groupAnimals(herd, 'tipo')).toEqual([
      { name: 'bovino', value: 2 },
      { name: 'ovino', value: 2 },
    ])
    expect(groupAnimals(herd, 'sexo')).toEqual([
      { name: 'hembra', value: 2 },
      { name: 'macho', value: 1 },
      { name: 'sin sexo', value: 1 },
    ])
    expect(groupAnimals(herd, 'salud')).toEqual([
      { name: 'Sano', value: 3 },
      { name: 'En tratamiento', value: 1 },
    ])
  })
})

describe('lastMonths', () => {
  it('crosses the year boundary', () => {
    expect(lastMonths('2026-02-10', 3).map((m) => m.key)).toEqual(['2025-12', '2026-01', '2026-02'])
  })
})

describe('buildProductionSeries', () => {
  it('keeps only the period and orders products by total', () => {
    const { data, series } = buildProductionSeries(
      [
        { date: '2026-11-02', product_type: 'huevo', quantity: 30 },
        { date: '2026-10-15', product_type: 'leche', quantity: '50' },
        { date: '2026-10-20', product_type: 'leche', quantity: 10 },
        { date: '2026-05-01', product_type: 'miel', quantity: 99 },
      ],
      '2026-11-14',
      3,
    )
    expect(series).toEqual([
      { key: 's0', label: 'Leche', unit: 'L' },
      { key: 's1', label: 'Huevos', unit: 'unidades' },
    ])
    expect(data).toEqual([
      { mes: 'Sep', s0: 0, s1: 0 },
      { mes: 'Oct', s0: 60, s1: 0 },
      { mes: 'Nov', s0: 0, s1: 30 },
    ])
  })

  it('merges a legacy type into the current one and labels it with accents', () => {
    const { series, data } = buildProductionSeries(
      [
        { date: '2026-11-02', product_type: 'huevo', quantity: 30, unit: 'unidades' },
        { date: '2026-11-03', product_type: 'huevos', quantity: 12, unit: 'unidades' },
        { date: '2026-11-04', product_type: 'cafe_cacao', quantity: 1, unit: 'kg' },
      ],
      '2026-11-14',
      1,
    )
    expect(series.map((s) => s.label)).toEqual(['Huevos', 'Café y cacao'])
    expect(data[0].s0).toBe(42)
  })

  it('never sums two units of one type, and adds decimals without float noise', () => {
    const { series, data } = buildProductionSeries(
      [
        { date: '2026-11-02', product_type: 'leche', quantity: 0.1, unit: 'L' },
        { date: '2026-11-03', product_type: 'leche', quantity: 0.2, unit: 'L' },
        { date: '2026-11-04', product_type: 'queso', quantity: 5, unit: 'kg' },
      ],
      '2026-11-14',
      1,
    )
    expect(series).toEqual([
      { key: 's0', label: 'Leche (kg)', unit: 'kg' },
      { key: 's1', label: 'Leche (L)', unit: 'L' },
    ])
    expect(data[0]).toEqual({ mes: 'Nov', s0: 5, s1: 0.3 })
  })
})
