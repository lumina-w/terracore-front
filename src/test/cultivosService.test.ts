import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@/lib/db', async () => (await import('./fakeDexie')).fakeDbModule())
vi.mock('@/services/auth', () => ({ fetchWithAuth: vi.fn() }))

import { fetchWithAuth } from '@/services/auth'
import { cropFromRow, cropToPayload, importCrops } from '@/features/cultivos/cultivosService'
import type { CropDraft } from '@/features/cultivos/types'
import { db } from '@/lib/db'
import { resetFakeDb, type FakeDb } from './fakeDexie'

const RECORDS: CropDraft[] = [
  {
    code: 'CUL-001',
    type: 'frutales',
    name: 'Plátano',
    location: 'Lote 1',
    variety: 'Hartón',
    area_hectares: '2.50',
    planting_date: '2026-01-15',
    status: 'activo',
    facility: 'f-1',
    note: '',
  },
]

/**
 * A minimal stand-in for `Response`. `clone()` returns an equivalent object
 * so `importCrops` can peek at the body on a 400 without consuming the one
 * real read a genuine `Response` only allows.
 */
function jsonResponse(status: number, body: unknown): Response {
  const make = (): Response =>
    ({
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
      clone: () => make(),
    }) as unknown as Response
  return make()
}

describe('importCrops', () => {
  beforeEach(() => {
    vi.mocked(fetchWithAuth).mockReset()
  })

  it('returns the SUCCESS body as-is instead of the old {created, errors, total} shape', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(201, {
        status: 'SUCCESS',
        created: 2,
        message: '2 cultivos importados exitosamente',
      }),
    )

    const result = await importCrops(RECORDS)

    expect(result).toEqual({
      status: 'SUCCESS',
      created: 2,
      message: '2 cultivos importados exitosamente',
    })
  })

  it('returns a VALIDATION_FAILED body instead of throwing, with per-row field errors', async () => {
    const body = {
      status: 'VALIDATION_FAILED',
      total_rows: 2,
      error_count: 1,
      error_rows: [1],
      errors: [{ row: 1, fields: { code: ["Campo 'Código': 'CUL-001' ya existe"] } }],
      message: 'Archivo contiene errores en 1 filas. Por favor corrige y vuelve a intentar.',
    }
    vi.mocked(fetchWithAuth).mockResolvedValue(jsonResponse(400, body))

    const result = await importCrops(RECORDS)

    expect(result).toEqual(body)
  })

  it('still throws on a genuine failure such as a 403 from a non-admin', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(403, { detail: 'No tienes permiso para realizar esta acción.' }),
    )

    await expect(importCrops(RECORDS)).rejects.toThrow(
      'No tienes permiso para realizar esta acción.',
    )
  })
})

describe('cropFromRow / cropToPayload', () => {
  it('maps a Dexie row to the shape the screen uses, keeping the area as the server sent it', () => {
    const crop = cropFromRow({
      id: 'c-1',
      code: 'PLA-001',
      type: 'frutales',
      name: 'Plátano',
      location: 'Lote 1',
      variety: null,
      area_hectares: '2.50',
      planting_date: '2026-01-15',
      status: 'activo',
      facility: undefined,
      note: null,
      created_at: '2026-02-01T10:00:00Z',
      _dirty: true,
    })
    expect(crop).toMatchObject({
      id: 'c-1',
      variety: '',
      area_hectares: '2.50',
      facility: null,
      note: '',
      _dirty: true,
    })
  })

  it('sends only the fields the server accepts', () => {
    expect(cropToPayload({ ...RECORDS[0], facility: 'f-1' })).toEqual({
      code: 'CUL-001',
      type: 'frutales',
      name: 'Plátano',
      location: 'Lote 1',
      variety: 'Hartón',
      area_hectares: '2.50',
      planting_date: '2026-01-15',
      status: 'activo',
      facility: 'f-1',
      note: '',
    })
  })
})

describe('importCrops offline', () => {
  beforeEach(() => {
    vi.mocked(fetchWithAuth).mockReset()
    resetFakeDb(db as unknown as FakeDb)
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('saves every row as a pending creation and tells the caller it was queued', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)

    const result = await importCrops([...RECORDS, { ...RECORDS[0], code: 'CUL-002' }])

    expect(fetchWithAuth).not.toHaveBeenCalled()
    expect(result).toMatchObject({ status: 'SUCCESS', created: 2, activity_logged: true })
    const fake = db as unknown as FakeDb
    const rows = await fake.crops.toArray()
    expect(rows.map((r) => r.code).sort()).toEqual(['CUL-001', 'CUL-002'])
    expect(rows.every((r) => r._dirty === true)).toBe(true)
    const queued = await fake.outbox.toArray()
    expect(queued).toHaveLength(2)
    expect(queued.every((e) => e.model === 'crops' && e.operation === 'create')).toBe(true)
  })

  it('falls back to the device when the connection drops during the request', async () => {
    vi.mocked(fetchWithAuth).mockRejectedValue(new TypeError('Failed to fetch'))

    const result = await importCrops(RECORDS)

    expect(result).toMatchObject({ status: 'SUCCESS', created: 1 })
    expect(await (db as unknown as FakeDb).outbox.count()).toBe(1)
  })
})
