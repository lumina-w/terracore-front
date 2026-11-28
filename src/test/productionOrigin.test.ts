import { describe, it, expect } from 'vitest'
import {
  TYPE_INFO,
  animalCompatible,
  cropYields,
  normalizeType,
  typeOfCrop,
  typesOfBranch,
} from '@/features/produccion/catalog'
import { batchMovementsDelta, type BatchMovement } from '@/hooks/useBatchMovements'
import { availableToSell } from '@/features/finance/moneyService'
import { animalAge, animalAgeYears } from '@/features/animales/types'
import { fromBackend } from '@/features/produccion/produccionService'
import type { BackendBatch } from '@/features/produccion/types'

const hen = { type: 'avicola', species: 'Gallina', sex: 'hembra', purposes: ['huevos_consumo'] }

describe('production classification', () => {
  it('gives every type its branch and ID prefix', () => {
    expect(TYPE_INFO.huevos).toMatchObject({ branch: 'pecuaria', prefix: 'HUE' })
    expect(TYPE_INFO.cafe_cacao).toMatchObject({ branch: 'agricola', prefix: 'CAF' })
    expect(typesOfBranch('pecuaria')).toContain('otro')
    expect(typesOfBranch('agricola')).not.toContain('leche')
  })

  it('reads a batch saved with an old type as the new one', () => {
    expect(normalizeType('huevo')).toBe('huevos')
    expect(normalizeType('miel')).toBe('apicolas')
    const batch = fromBackend({
      id: 'b',
      batch_code: 'MIL-2026-05-03-001',
      date: '2026-05-03',
      product_type: 'miel',
      quantity: '5',
      unit: 'kg',
      supplies_used: [],
      responsible: null,
      hours_worked: null,
      cost: null,
      notes: '',
    } as unknown as BackendBatch)
    expect(batch).toMatchObject({ tipo: 'apicolas', productoNombre: 'Miel', estado: 'disponible' })
  })
})

describe('which animals can have produced a batch', () => {
  it('takes hens laying for consumption for chicken eggs', () => {
    expect(animalCompatible(hen, 'huevos', 'Huevo de gallina')).toBe(true)
    expect(animalCompatible({ ...hen, sex: 'macho' }, 'huevos', 'Huevo de gallina')).toBe(false)
    expect(animalCompatible({ ...hen, species: 'Codorniz' }, 'huevos', 'Huevo de gallina')).toBe(
      false,
    )
    expect(
      animalCompatible({ ...hen, purposes: ['reproduccion'] }, 'huevos', 'Huevo de gallina'),
    ).toBe(false)
  })

  it('leaves a breeding-only cow out of the milk, and counts an unmarked one in', () => {
    const cow = { type: 'bovino', sex: 'hembra' }
    expect(animalCompatible({ ...cow, purposes: ['reproduccion'] }, 'leche', 'Leche de vaca')).toBe(
      false,
    )
    expect(animalCompatible({ ...cow, purposes: [] }, 'leche', 'Leche de vaca')).toBe(true)
    expect(animalCompatible({ ...cow, type: 'caprino' }, 'leche', 'Leche de vaca')).toBe(false)
  })

  it('matches a crop cycle to the type it yields', () => {
    expect(cropYields('bebidas', 'cafe_cacao')).toBe(true)
    expect(cropYields('cereales', 'cafe_cacao')).toBe(false)
    expect(cropYields('ornamentales', 'otro')).toBe(true)
    expect(typeOfCrop('frutales')).toBe('frutas')
  })
})

describe('what is left of a batch', () => {
  const m = (kind: 'salida' | 'ajuste', quantity: number): BatchMovement => ({
    id: `${kind}-${quantity}`,
    batch: 'b-1',
    kind,
    reason: kind === 'salida' ? 'perdida' : 'correccion',
    reasonDetail: '',
    quantity,
    date: '2026-05-04',
    note: '',
  })

  it('takes the sales and the exits out and applies the adjustments', () => {
    // 120 eggs: 90 sold, 5 broken, then a count finds 2 fewer.
    const delta = batchMovementsDelta([m('salida', 5), m('ajuste', -2)], 'b-1')
    expect(delta).toBe(-7)
    const sales = [{ id: 's-1', batch: 'b-1', quantity: 90 }]
    expect(availableToSell(120, sales, 'b-1', undefined, delta)).toBe(23)
  })
})

describe('animal age', () => {
  it('reads in years, months, weeks and days', () => {
    expect(animalAge('2023-05-01', '2026-05-01')).toBe('3 años')
    expect(animalAge('2023-05-01', '2026-05-02')).toBe('3 años, 1 día')
    expect(animalAge('2026-01-10', '2026-05-12')).toBe('4 meses, 2 días')
    expect(animalAge('2026-05-01', '2026-05-13')).toBe('1 semana, 5 días')
    expect(animalAge('2026-05-13', '2026-05-13')).toBe('0 días')
    expect(animalAge('2024-01-31', '2024-03-01')).toBe('1 mes, 1 día')
    expect(animalAge('2023-02-10', '2026-05-25')).toBe('3 años, 3 meses, 2 semanas, 1 día')
    expect(animalAgeYears('2024-05-13', '2026-05-13')).toBe(2)
  })
})
