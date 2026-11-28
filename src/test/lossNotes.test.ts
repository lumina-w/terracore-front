import { describe, expect, it } from 'vitest'
import { lossFromBackend, lossToBackend } from '@/features/finance/financeService'
import type { BackendLossRecord } from '@/features/finance/types'

const row: BackendLossRecord = {
  id: 'l-1',
  cause: 'clima',
  facility: 'f-1',
  description: 'Granizada',
  estimated_value: '15000.00',
  occurred_at: '2026-11-20',
  animal: null,
  batch: null,
  supply: null,
  quantity: '2',
  recorded_by: null,
  recorded_by_name: null,
  created_at: '2026-11-20T10:00:00Z',
}

describe('loss notes', () => {
  it('reads the notes, empty for a record from before the field', () => {
    expect(lossFromBackend({ ...row, notes: 'Lote norte' }).notes).toBe('Lote norte')
    expect(lossFromBackend(row).notes).toBe('')
  })

  it('sends the notes trimmed, apart from the description', () => {
    const { id: _id, recordedByName: _r, createdAt: _c, ...draft } = lossFromBackend(row)
    const body = lossToBackend({ ...draft, notes: '  Revisado con el seguro ' })
    expect(body).toMatchObject({ description: 'Granizada', notes: 'Revisado con el seguro' })
  })
})
