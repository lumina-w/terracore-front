import { describe, expect, it } from 'vitest'
import {
  hasActiveFilter,
  nextCropCode,
  viewCrops,
  type CropViewState,
} from '@/features/cultivos/cropView'
import { CROP_TYPE_PREFIX, type Crop } from '@/features/cultivos/types'

function crop(over: Partial<Crop>): Crop {
  return {
    id: over.code ?? 'x',
    code: 'PLA-001',
    type: 'frutales',
    name: 'Plátano',
    location: 'Lote 1',
    variety: '',
    area_hectares: '1',
    planting_date: '2026-01-01',
    status: 'activo',
    close_reason: null,
    closed_at: null,
    loss_cause: '',
    close_note: '',
    partial_losses: [],
    facility: null,
    note: '',
    ...over,
  }
}

const CROPS = [
  crop({
    code: 'PLA-001',
    type: 'frutales',
    name: 'Plátano',
    location: 'Lote 1',
    variety: 'Hartón',
    area_hectares: '2.5',
    note: 'ladera',
  }),
  crop({
    code: 'CAC-001',
    type: 'bebidas',
    name: 'Cacao',
    location: 'Lote 1',
    variety: 'CCN-51',
    area_hectares: '10',
    planting_date: '2025-06-01',
  }),
  crop({
    code: 'CAF-001',
    type: 'bebidas',
    name: 'Café',
    location: 'Lote 1',
    area_hectares: '0.5',
    status: 'perdido',
    close_reason: 'perdida_total',
    closed_at: '2026-04-30',
    loss_cause: 'clima',
    close_note: '',
    partial_losses: [],
    planting_date: '2026-03-01',
  }),
]

describe('Hortalizas type', () => {
  const withHor = [...CROPS, crop({ code: 'HOR-001', type: 'hortalizas', area_hectares: '0.3' })]

  it('is found by search and by the type filter, using its label', () => {
    expect(codes(viewCrops(withHor, { ...EMPTY, query: 'hortaliza' }))).toEqual(['HOR-001'])
    expect(codes(viewCrops(withHor, { ...EMPTY, filters: { type: ['Hortalizas'] } }))).toEqual([
      'HOR-001',
    ])
  })

  it('suggests the HOR prefix for the next code', () => {
    expect(nextCropCode(CROP_TYPE_PREFIX.hortalizas, withHor)).toBe('HOR-002')
  })
})

const EMPTY: CropViewState = { query: '', filters: {}, sortKey: null, sortDir: 'asc' }
const codes = (list: Crop[]) => list.map((c) => c.code)

describe('viewCrops', () => {
  it('returns the list as is when nothing is applied', () => {
    expect(viewCrops(CROPS, EMPTY)).toEqual(CROPS)
  })

  it('searches code, variety, type label and note without caring for case or accents', () => {
    const find = (query: string) => codes(viewCrops(CROPS, { ...EMPTY, query }))
    expect(find('pla')).toEqual(['PLA-001'])
    expect(find('harton')).toEqual(['PLA-001'])
    expect(find('CAFE')).toEqual(['CAF-001'])
    expect(find('ladera')).toEqual(['PLA-001'])
    expect(find('nada')).toEqual([])
  })

  it('filters by the type and status labels chosen in the chips and headers', () => {
    expect(
      codes(viewCrops(CROPS, { ...EMPTY, filters: { type: ['Cultivos para bebidas'] } })),
    ).toEqual(['CAC-001', 'CAF-001'])
    expect(codes(viewCrops(CROPS, { ...EMPTY, filters: { status: ['Pérdida total'] } }))).toEqual([
      'CAF-001',
    ])
    expect(codes(viewCrops(CROPS, { ...EMPTY, filters: { status: ['En curso'] } }))).toEqual([
      'PLA-001',
      'CAC-001',
    ])
  })

  it('filters by text columns, area range and planting date range', () => {
    const run = (filters: CropViewState['filters']) =>
      codes(viewCrops(CROPS, { ...EMPTY, filters }))
    expect(run({ code: 'cac' })).toEqual(['CAC-001'])
    expect(run({ variety: 'hart' })).toEqual(['PLA-001'])
    expect(run({ area: { min: '1', max: '' } })).toEqual(['PLA-001', 'CAC-001'])
    expect(run({ area: { min: '', max: '2.5' } })).toEqual(['PLA-001', 'CAF-001'])
    expect(run({ planting_date: { min: '2026-01-01', max: '2026-02-01' } })).toEqual(['PLA-001'])
    // An open cycle has no closing date: a closing range leaves it out.
    expect(run({ closed_at: { min: '2026-04-01', max: '2026-04-30' } })).toEqual(['CAF-001'])
  })

  it('sorts numbers as numbers, both ways, without touching the source list', () => {
    const asc = viewCrops(CROPS, { ...EMPTY, sortKey: 'area', sortDir: 'asc' })
    expect(codes(asc)).toEqual(['CAF-001', 'PLA-001', 'CAC-001'])
    const desc = viewCrops(CROPS, { ...EMPTY, sortKey: 'area', sortDir: 'desc' })
    expect(codes(desc)).toEqual(['CAC-001', 'PLA-001', 'CAF-001'])
    expect(codes(CROPS)).toEqual(['PLA-001', 'CAC-001', 'CAF-001'])
  })

  it('sorts dates and codes', () => {
    expect(codes(viewCrops(CROPS, { ...EMPTY, sortKey: 'planting_date' }))).toEqual([
      'CAC-001',
      'PLA-001',
      'CAF-001',
    ])
    expect(codes(viewCrops(CROPS, { ...EMPTY, sortKey: 'code' }))).toEqual([
      'CAC-001',
      'CAF-001',
      'PLA-001',
    ])
  })
})

describe('hasActiveFilter', () => {
  it('is false for the empty view and true for any search, filter or sort', () => {
    expect(hasActiveFilter(EMPTY)).toBe(false)
    expect(hasActiveFilter({ ...EMPTY, filters: { type: [], area: { min: '', max: '' } } })).toBe(
      false,
    )
    expect(hasActiveFilter({ ...EMPTY, query: ' a ' })).toBe(true)
    expect(hasActiveFilter({ ...EMPTY, filters: { type: ['Cacao'] } })).toBe(true)
    expect(hasActiveFilter({ ...EMPTY, filters: { area: { min: '1', max: '' } } })).toBe(true)
    expect(hasActiveFilter({ ...EMPTY, sortKey: 'code' })).toBe(true)
  })
})

describe('nextCropCode', () => {
  it('starts at 001 and continues after the highest code of that prefix', () => {
    expect(nextCropCode('PLA', [])).toBe('PLA-001')
    expect(
      nextCropCode('PLA', [{ code: 'PLA-001' }, { code: 'PLA-009' }, { code: 'CAC-020' }]),
    ).toBe('PLA-010')
    expect(nextCropCode('CAC', [{ code: 'CUL-001' }])).toBe('CAC-001')
  })
})
