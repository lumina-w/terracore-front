import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'

// The hooks that write outside offlineMutation follow the same rule: a server
// rejection is shown and never queued for POST /sync/, which would apply it
// without the role, plan and validation checks the REST endpoint just ran.
vi.mock('dexie-react-hooks', () => ({ useLiveQuery: () => [] }))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({
    facilityId: null,
    facilities: [
      { id: 'f-1', name: 'Finca', type: 'farm', address: '', is_active: true, created_at: '' },
    ],
  }),
}))
vi.mock('@/hooks/useOnlineStatus', () => ({ useOnlineStatus: () => true }))
vi.mock('@/services/auth', () => ({ fetchWithAuth: vi.fn(), fetchAllPages: vi.fn() }))
vi.mock('@/lib/outbox', () => ({ addToOutbox: vi.fn() }))
vi.mock('@/lib/db', () => {
  const table = () => ({
    put: vi.fn(),
    update: vi.fn(),
    get: vi.fn(),
    delete: vi.fn(),
    bulkDelete: vi.fn(),
  })
  return {
    db: {
      animals: table(),
      supplies: table(),
      tools: table(),
      production_batches: table(),
      vaccine_records: table(),
    },
  }
})
vi.mock('@/features/insumos/insumosService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/insumos/insumosService')>()),
  adjustStock: vi.fn(),
}))

import { fetchWithAuth } from '@/services/auth'
import { addToOutbox } from '@/lib/outbox'
import { db } from '@/lib/db'
import { adjustStock } from '@/features/insumos/insumosService'
import { useAnimales } from '@/hooks/useAnimales'
import { useInsumos } from '@/hooks/useInsumos'
import type { Insumo } from '@/features/insumos/types'

type MockTable = Record<
  'put' | 'update' | 'get' | 'delete' | 'bulkDelete',
  ReturnType<typeof vi.fn>
>
const animals = db.animals as unknown as MockTable
const supplies = db.supplies as unknown as MockTable

function jsonResponse(status: number, body: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response
}

const FIELD_SUMMARY =
  'Hay errores en los campos enviados. Revisa la información e intenta de nuevo.'

const INSUMO = { nombre: 'Sal mineralizada', cantidad: 10 } as unknown as Insumo

beforeEach(() => {
  vi.mocked(fetchWithAuth).mockReset()
  vi.mocked(addToOutbox).mockReset()
  vi.mocked(adjustStock).mockReset()
  for (const t of [animals, supplies]) for (const fn of Object.values(t)) fn.mockReset()
})

describe('bulk delete', () => {
  it('surfaces a 403 and keeps the rows instead of queuing the deletes', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(403, { detail: 'No tienes permiso para realizar esta acción.' }),
    )
    const { result } = renderHook(() => useAnimales())

    await expect(result.current.bulkDelete(['a-1', 'a-2'])).rejects.toThrow(
      'No tienes permiso para realizar esta acción.',
    )
    expect(addToOutbox).not.toHaveBeenCalled()
    expect(animals.delete).not.toHaveBeenCalled()
    expect(animals.bulkDelete).not.toHaveBeenCalled()
  })

  it('removes the rows locally once the server deleted them', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(jsonResponse(200, { deleted_count: 2 }))
    const { result } = renderHook(() => useAnimales())

    await result.current.bulkDelete(['a-1', 'a-2'])
    expect(animals.bulkDelete).toHaveBeenCalledWith(['a-1', 'a-2'])
    expect(addToOutbox).not.toHaveBeenCalled()
  })
})

describe('supply create', () => {
  it('surfaces a 400 with the field message and does not queue it', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(400, {
        detail: FIELD_SUMMARY,
        errors: { last_purchase: ['La fecha de última compra no puede ser una fecha futura.'] },
      }),
    )
    const { result } = renderHook(() => useInsumos())

    await expect(result.current.create(INSUMO)).rejects.toThrow(
      'La fecha de última compra no puede ser una fecha futura.',
    )
    expect(addToOutbox).not.toHaveBeenCalled()
    expect(supplies.put).not.toHaveBeenCalled()
  })

  it('queues the supply when the create never reached the server', async () => {
    vi.mocked(fetchWithAuth).mockRejectedValue(new TypeError('Failed to fetch'))
    const { result } = renderHook(() => useInsumos())

    await result.current.create(INSUMO)
    expect(addToOutbox).toHaveBeenCalledWith(
      'supplies',
      'create',
      expect.any(String),
      expect.objectContaining({ name: 'Sal mineralizada' }),
    )
  })

  it('sends the initial stock with the create, so no second call can fail after it', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(jsonResponse(201, { id: 's-1', quantity: '10' }))
    const { result } = renderHook(() => useInsumos())

    await result.current.create(INSUMO)
    expect(fetchWithAuth).toHaveBeenCalledTimes(1)
    expect(adjustStock).not.toHaveBeenCalled()
    expect(supplies.put).toHaveBeenCalledTimes(1)
    expect(addToOutbox).not.toHaveBeenCalled()
  })
})
