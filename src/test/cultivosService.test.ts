import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  fetchAllPages: vi.fn(),
}))

import { fetchWithAuth, fetchAllPages } from '@/services/auth'
import { getCrops, importCrops } from '@/features/cultivos/cultivosService'
import type { CropDraft } from '@/features/cultivos/types'

const RECORDS: CropDraft[] = [
  {
    code: 'CUL-001',
    type: 'platano',
    variety: 'Hartón',
    area_hectares: '2.50',
    planting_date: '2026-01-15',
    status: 'activo',
    facility: null,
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

describe('getCrops', () => {
  beforeEach(() => {
    vi.mocked(fetchAllPages).mockReset()
    vi.mocked(fetchAllPages).mockResolvedValue([])
  })

  it('requests the unfiltered list with no filters', async () => {
    await getCrops(null)

    expect(fetchAllPages).toHaveBeenCalledWith('/api/v1/crops/')
  })

  it('sends search, type and status as query params, resolved server-side', async () => {
    await getCrops(null, { search: 'lote norte', type: 'cacao', status: 'activo' })

    const url = vi.mocked(fetchAllPages).mock.calls[0][0]
    const params = new URL(url, 'http://x').searchParams
    expect(params.get('search')).toBe('lote norte')
    expect(params.get('type')).toBe('cacao')
    expect(params.get('status')).toBe('activo')
  })

  it('trims search and omits "all" type/status instead of sending them', async () => {
    await getCrops(null, { search: '  ', type: 'all', status: 'all' })

    expect(fetchAllPages).toHaveBeenCalledWith('/api/v1/crops/')
  })

  it('combines filters with the facility param', async () => {
    await getCrops('fac-1', { search: 'nota' })

    const url = vi.mocked(fetchAllPages).mock.calls[0][0]
    expect(url).toContain('facility=fac-1')
    expect(url).toContain('search=nota')
  })
})
