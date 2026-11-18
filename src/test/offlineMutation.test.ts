import { describe, it, expect, vi, beforeEach } from 'vitest'

// The outbox is replayed through POST /sync/, which skips the role, plan and
// validation checks of the REST endpoints: only a request that never reached
// the server may land there.
vi.mock('@/lib/outbox', () => ({ addToOutbox: vi.fn() }))
vi.mock('@/lib/db', () => {
  const table = () => ({ put: vi.fn(), delete: vi.fn(), get: vi.fn() })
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

import { addToOutbox } from '@/lib/outbox'
import { db } from '@/lib/db'
import { offlineMutation } from '@/lib/offlineMutation'
import { ApiError } from '@/lib/apiError'

const FIELD_SUMMARY =
  'Hay errores en los campos enviados. Revisa la información e intenta de nuevo.'

function jsonResponse(status: number, body: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response
}

const animals = db.animals as unknown as {
  put: ReturnType<typeof vi.fn>
  delete: ReturnType<typeof vi.fn>
}

function mutate(
  apiCall: () => Promise<Response>,
  operation: 'create' | 'update' | 'delete' = 'update',
  isOnline = true,
) {
  return offlineMutation({
    model: 'animals',
    operation,
    record_id: 'a-1',
    payload: { id: 'a-1', name: 'Lola' },
    apiCall,
    isOnline,
  })
}

async function captureError(run: () => Promise<unknown>): Promise<unknown> {
  try {
    await run()
  } catch (e) {
    return e
  }
  throw new Error('expected the call to reject')
}

beforeEach(() => {
  vi.mocked(addToOutbox).mockReset()
  animals.put.mockReset()
  animals.delete.mockReset()
})

describe('offlineMutation', () => {
  it('queues the write when fetch fails with a network error', async () => {
    const result = await mutate(() => Promise.reject(new TypeError('Failed to fetch')), 'create')

    expect(result).toEqual({ success: false, offline: true })
    expect(addToOutbox).toHaveBeenCalledWith('animals', 'create', 'a-1', {
      id: 'a-1',
      name: 'Lola',
    })
    expect(animals.put).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'a-1', name: 'Lola', _dirty: true }),
    )
  })

  it('stamps a local creation with a Bogotá created_at, and keeps it out of the outbox', async () => {
    vi.useFakeTimers()
    // 20:00 in Bogotá on the last day of the month is already the 1st in UTC.
    vi.setSystemTime(new Date('2026-12-01T01:00:00Z'))
    try {
      await mutate(vi.fn(), 'create', false)
    } finally {
      vi.useRealTimers()
    }
    const row = animals.put.mock.calls[0][0]
    expect(row.created_at).toBe('2026-11-30T20:00:00.000-05:00')
    expect(vi.mocked(addToOutbox).mock.calls[0][3]).not.toHaveProperty('created_at')
  })

  it('does not stamp created_at on an update', async () => {
    await mutate(vi.fn(), 'update', false)
    expect(animals.put.mock.calls[0][0]).not.toHaveProperty('created_at')
  })

  it('queues the write when the device is offline', async () => {
    const apiCall = vi.fn()
    const result = await mutate(apiCall, 'update', false)

    expect(result).toEqual({ success: true, offline: true })
    expect(apiCall).not.toHaveBeenCalled()
    expect(addToOutbox).toHaveBeenCalledWith('animals', 'update', 'a-1', expect.any(Object))
  })

  it('throws the field message of a 400 and does not queue it', async () => {
    const error = await captureError(() =>
      mutate(() =>
        Promise.resolve(
          jsonResponse(400, {
            detail: FIELD_SUMMARY,
            errors: { birth_date: ['La fecha de nacimiento no puede ser una fecha futura.'] },
          }),
        ),
      ),
    )

    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).status).toBe(400)
    expect((error as ApiError).message).toBe(
      'La fecha de nacimiento no puede ser una fecha futura.',
    )
    expect(addToOutbox).not.toHaveBeenCalled()
    expect(animals.put).not.toHaveBeenCalled()
  })

  it('throws the detail of a 403 and does not queue it', async () => {
    await expect(
      mutate(() =>
        Promise.resolve(
          jsonResponse(403, { detail: 'No tienes permiso para realizar esta acción.' }),
        ),
      ),
    ).rejects.toThrow('No tienes permiso para realizar esta acción.')
    expect(addToOutbox).not.toHaveBeenCalled()
    expect(animals.put).not.toHaveBeenCalled()
  })

  it('throws on a 500 and does not queue it', async () => {
    await expect(
      mutate(() =>
        Promise.resolve(
          jsonResponse(500, {
            detail: 'Ocurrió un error interno. Por favor intenta de nuevo más tarde.',
          }),
        ),
      ),
    ).rejects.toThrow('Ocurrió un error interno. Por favor intenta de nuevo más tarde.')
    expect(addToOutbox).not.toHaveBeenCalled()
  })

  it('throws on a 500 without a json body and does not queue it', async () => {
    const notJson = {
      ok: false,
      status: 502,
      json: async () => {
        throw new SyntaxError('Unexpected token <')
      },
    } as unknown as Response
    await expect(mutate(() => Promise.resolve(notJson))).rejects.toThrow('(502)')
    expect(addToOutbox).not.toHaveBeenCalled()
  })

  it('does not queue a 401 that fetchWithAuth could not refresh', async () => {
    await expect(
      mutate(() =>
        Promise.resolve(jsonResponse(401, { detail: 'Tu sesión expiró. Inicia sesión de nuevo.' })),
      ),
    ).rejects.toThrow('Tu sesión expiró. Inicia sesión de nuevo.')
    expect(addToOutbox).not.toHaveBeenCalled()
  })

  it('keeps the local row when the server rejects a delete', async () => {
    await expect(
      mutate(
        () =>
          Promise.resolve(
            jsonResponse(403, { detail: 'No tienes permiso para realizar esta acción.' }),
          ),
        'delete',
      ),
    ).rejects.toThrow('No tienes permiso')
    expect(animals.delete).not.toHaveBeenCalled()
    expect(addToOutbox).not.toHaveBeenCalled()
  })

  it('rethrows an error that is not a network failure without queuing it', async () => {
    await expect(mutate(() => Promise.reject(new Error('boom')))).rejects.toThrow('boom')
    expect(addToOutbox).not.toHaveBeenCalled()
  })

  it('stores the server record once the server accepts the write', async () => {
    const result = await mutate(
      () => Promise.resolve(jsonResponse(201, { id: 'a-1', name: 'Lola', version: 1 })),
      'create',
    )

    expect(result).toEqual({ success: true, data: { id: 'a-1', name: 'Lola', version: 1 } })
    expect(animals.put).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'a-1', name: 'Lola', _dirty: false }),
    )
    expect(addToOutbox).not.toHaveBeenCalled()
  })
})
