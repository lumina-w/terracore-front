import { describe, expect, it, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
vi.mock('dexie-react-hooks', async () => (await import('@/test/liveQuery')).liveQueryModule())

import { db } from '@/lib/db'
import { useTakenCodes } from '@/hooks/useTakenCodes'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb

beforeEach(() => resetFakeDb(fake))

describe('useTakenCodes', () => {
  it('lists every live code on the device, other facilities included, deleted rows out', async () => {
    await fake.animals.put({ id: 'a1', code: 'BOV-001', facility: 'f-1', deleted_at: null })
    await fake.animals.put({
      id: 'a2',
      code: 'BOV-009',
      facility: 'f-2',
      deleted_at: '2026-10-01T00:00:00Z',
    })
    await fake.animals.put({ id: 'a3', code: 'POR-002', facility: 'f-2', deleted_at: null })
    await fake.crops.put({ id: 'c1', code: 'PLA-004', facility: null, deleted_at: null })

    const animals = renderHook(() => useTakenCodes('animals'))
    await waitFor(() => expect(animals.result.current.sort()).toEqual(['BOV-001', 'POR-002']))

    const crops = renderHook(() => useTakenCodes('crops'))
    await waitFor(() => expect(crops.result.current).toEqual(['PLA-004']))
  })
})
