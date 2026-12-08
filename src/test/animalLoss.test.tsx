import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
// The live query is Dexie's own; the sum it runs is `healthCostOf`.
vi.mock('dexie-react-hooks', () => ({ useLiveQuery: () => 75000.5 }))

import { db } from '@/lib/db'
import { healthCostOf, useLostInvestment } from '@/lib/animalLoss'

beforeEach(async () => {
  await db.vaccine_records.clear()
})

describe('lost investment of a dead animal', () => {
  it('adds the purchase price and its health costs, skipping deleted records', async () => {
    await db.vaccine_records.bulkPut([
      { id: 'v1', animal: 'a1', treatment_cost: '50000', deleted_at: null },
      { id: 'v2', animal: 'a1', treatment_cost: '25000.5', deleted_at: null },
      { id: 'v3', animal: 'a1', treatment_cost: '99999', deleted_at: '2026-01-01' },
      { id: 'v4', animal: 'a2', treatment_cost: '70000', deleted_at: null },
    ] as never)
    expect(await healthCostOf('a1')).toBe(75000.5)
    const { result } = renderHook(() => useLostInvestment('a1', 2_000_000))
    expect(result.current).toEqual({ purchase: 2_000_000, health: 75000.5, total: 2_075_000.5 })
  })

  it('is 0 for an animal with no health records', async () => {
    expect(await healthCostOf('a9')).toBe(0)
    expect(await healthCostOf(undefined)).toBe(0)
  })
})
