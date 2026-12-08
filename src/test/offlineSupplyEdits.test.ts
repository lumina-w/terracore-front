import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'

// /sync/ turns a supply quantity it receives into an "Ajuste manual" against
// the server's stock. An offline edit must not carry the local quantity, or a
// stale value would undo a movement made elsewhere; only an offline stock
// adjustment sends one.
vi.mock('dexie-react-hooks', () => ({ useLiveQuery: () => [] }))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({ facilityId: null }),
}))
vi.mock('@/hooks/useOnlineStatus', () => ({ useOnlineStatus: () => false }))
vi.mock('@/services/auth', () => ({ fetchWithAuth: vi.fn(), fetchAllPages: vi.fn() }))
vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())

import { db } from '@/lib/db'
import { useInsumos } from '@/hooks/useInsumos'
import type { Insumo } from '@/features/insumos/types'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb

const INSUMO: Insumo = {
  _uuid: 's-1',
  id: 'IN-1',
  nombre: 'Sal',
  categoria: 'Suplementos',
  cantidad: 40,
  minimo: 10,
  unidad: 'kg',
  proveedor: '',
  ultimaCompra: '',
}

beforeEach(async () => {
  resetFakeDb(fake)
  await fake.supplies.put({
    id: 's-1',
    name: 'Sal',
    quantity: '35.00',
    facility: 'f-1',
    version: 4,
  })
})

describe('offline supply edits', () => {
  it('an edit queues no quantity and keeps the local stock', async () => {
    const { result } = renderHook(() => useInsumos())

    await result.current.update({ ...INSUMO, nombre: 'Sal fina' })

    const [entry] = await fake.outbox.toArray()
    expect(entry.payload).not.toHaveProperty('quantity')
    expect(entry.payload).toMatchObject({ name: 'Sal fina', version: 4 })
    expect(await fake.supplies.get('s-1')).toMatchObject({
      name: 'Sal fina',
      quantity: '35.00',
      facility: 'f-1',
    })
  })

  it('a note queues only the note', async () => {
    const { result } = renderHook(() => useInsumos())

    await result.current.patchNote('s-1', 'Revisar lote')

    const [entry] = await fake.outbox.toArray()
    expect(entry.payload).toEqual({ id: 's-1', nota: 'Revisar lote', version: 4 })
    expect(await fake.supplies.get('s-1')).toMatchObject({
      nota: 'Revisar lote',
      quantity: '35.00',
    })
  })

  it('a stock adjustment still queues the new quantity, kept by a later edit', async () => {
    const { result } = renderHook(() => useInsumos())

    await result.current.adjust('s-1', 'salida', 5, '')
    await result.current.update({ ...INSUMO, nombre: 'Sal fina' })

    const [entry] = await fake.outbox.toArray()
    expect(entry.payload).toMatchObject({ quantity: 30, name: 'Sal fina', version: 4 })
  })

  it('a stock adjustment carries the base stock and an adjustment id', async () => {
    const { result } = renderHook(() => useInsumos())

    await result.current.adjust('s-1', 'salida', 5, '')
    await result.current.adjust('s-1', 'entrada', 2, '')

    const [entry] = await fake.outbox.toArray()
    // Both adjustments against the 35 the device knew: /sync/ applies -3.
    expect(entry.payload).toMatchObject({ quantity: 32, quantity_base: 35, version: 4 })
    expect(entry.payload).toHaveProperty('adjustment_id', expect.stringMatching(/^[0-9a-f-]{36}$/))
  })
})
