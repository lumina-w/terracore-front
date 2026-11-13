import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, renderHook, waitFor } from '@testing-library/react'

// Salud Animal against the vaccine endpoint as it is now: the POST discounts
// `supply_used` itself, `quantity_used` and `treatment_cost` are readable, the
// insumo of a record is fixed at creation and `applied_at` carries its offset.
vi.mock('dexie-react-hooks', () => ({ useLiveQuery: () => [] }))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({ facilityId: null }),
}))
vi.mock('@/hooks/useOnlineStatus', () => ({ useOnlineStatus: () => true }))
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  fetchAllPages: vi.fn(),
  getAuthHeader: () => ({}),
}))
vi.mock('@/lib/outbox', () => ({ addToOutbox: vi.fn() }))
vi.mock('@/lib/db', () => {
  const table = () => ({ put: vi.fn(), update: vi.fn(), get: vi.fn(), delete: vi.fn() })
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

import { fetchWithAuth, fetchAllPages } from '@/services/auth'
import { useSaludAnimal } from '@/hooks/useSaludAnimal'
import {
  fromBackend,
  importVacunas,
  doseDecreasedOf,
  isNextDoseBeforeApplied,
  NEXT_DOSE_BEFORE_APPLIED_MSG,
  supplyDecreasedOf,
  toBackendUpdate,
} from '@/features/salud-animal/saludService'
import { fmtDateTime } from '@/features/salud-animal/dates'
import { AnimalDetailModal } from '@/components/animals/AnimalDetailModal'
import type { BackendVaccineRecord, VacunaRecord } from '@/features/salud-animal/types'
import type { Animal } from '@/features/animales/types'

function jsonResponse(status: number, body: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response
}

const BACKEND_RECORD: BackendVaccineRecord = {
  id: 'rec-1',
  code: 'VAC-001',
  animal: 'ani-1',
  vaccine_name: 'Aftosa',
  applied_at: '2026-01-20T08:30:00-05:00',
  expires_at: '2026-07-20',
  responsible: 'user-1',
  result: 'exitoso',
  dose: '2.00',
  unit: 'ml',
  is_expired: false,
  is_due_soon: false,
  treatment_cost: '25000.00',
  supply_used: 'med-1',
  quantity_used: '3.00',
}

const RECORD: VacunaRecord = fromBackend(BACKEND_RECORD)

beforeEach(() => {
  vi.mocked(fetchWithAuth).mockReset()
  vi.mocked(fetchAllPages).mockReset()
})

describe('reading a vaccine record', () => {
  it('keeps quantity_used and treatment_cost from the API', () => {
    expect(RECORD.quantity_used).toBe(3)
    expect(RECORD.treatment_cost).toBe(25000)
    expect(RECORD.supply_used).toBe('med-1')
    expect('can_edit' in RECORD).toBe(false)
  })
})

describe('registering a vaccination', () => {
  it('sends one POST and hands back the stock the backend discounted', async () => {
    const supplyDecreased = {
      supply_id: 'med-1',
      supply_name: 'Ivermectina',
      quantity_decreased: 3,
      remaining: 7,
    }
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(201, { ...BACKEND_RECORD, supply_decreased: supplyDecreased }),
    )
    const { result } = renderHook(() => useSaludAnimal())

    const outcome = await result.current.create({ ...RECORD, _uuid: '' })

    const posts = vi.mocked(fetchWithAuth).mock.calls.filter(([, init]) => init?.method)
    expect(posts).toHaveLength(1)
    expect(posts[0][0]).toBe('/api/v1/health/vaccines/')
    expect(JSON.parse(String(posts[0][1]?.body))).toMatchObject({
      supply_used: 'med-1',
      quantity_used: '3',
      treatment_cost: '25000',
    })
    expect(supplyDecreasedOf(outcome.success ? outcome.data : null)).toEqual(supplyDecreased)
  })

  /** Every request that writes: the vaccine POST must be the only one. */
  function writes() {
    return vi
      .mocked(fetchWithAuth)
      .mock.calls.filter(([, init]) => init?.method && init.method !== 'GET')
      .map(([url]) => String(url))
  }

  const NO_SUPPLY = { supply_used: null, quantity_used: null }

  it('sends no stock request for the dose: the server discounts it with the record', async () => {
    const doseDecreased = {
      supply_id: 'vac-1',
      supply_name: 'Aftosa',
      discounted: true,
      quantity_decreased: 2,
      remaining: 8,
      unit: 'ml',
    }
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(201, {
        ...BACKEND_RECORD,
        ...NO_SUPPLY,
        dose_supply: 'vac-1',
        dose_quantity_used: '2.000',
        dose_decreased: doseDecreased,
      }),
    )
    const { result } = renderHook(() => useSaludAnimal())

    const outcome = await result.current.create({ ...RECORD, _uuid: '', ...NO_SUPPLY })

    expect(writes()).toEqual(['/api/v1/health/vaccines/'])
    const urls = vi.mocked(fetchWithAuth).mock.calls.map(([url]) => String(url))
    expect(urls.some((url) => /decrease-stock|adjust-stock/.test(url))).toBe(false)
    expect(outcome.doseShortage).toBeNull()
    expect(doseDecreasedOf(outcome.success ? outcome.data : null)).toMatchObject(doseDecreased)
  })

  it('hands back the dose the server did not discount for lack of stock', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(201, {
        ...BACKEND_RECORD,
        ...NO_SUPPLY,
        dose_supply: null,
        dose_quantity_used: null,
        dose_decreased: {
          supply_id: 'vac-1',
          supply_name: 'Aftosa',
          discounted: false,
          reason: 'insufficient_stock',
          available: 1.5,
          requested: 2,
          unit: 'ml',
        },
      }),
    )
    const { result } = renderHook(() => useSaludAnimal())

    const outcome = await result.current.create({ ...RECORD, _uuid: '', ...NO_SUPPLY })

    // The record is saved all the same, and nothing is discounted from here.
    expect(outcome.success).toBe(true)
    expect(writes()).toEqual(['/api/v1/health/vaccines/'])
    expect(outcome.doseShortage).toEqual({
      supply_id: 'vac-1',
      supply_name: 'Aftosa',
      available: 1.5,
      requested: 2,
      unit: 'ml',
    })
  })

  it('does not warn when the matching supply is the record own supply_used', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(201, {
        ...BACKEND_RECORD,
        dose_decreased: {
          supply_id: 'med-1',
          supply_name: 'Aftosa',
          discounted: false,
          reason: 'same_supply',
        },
      }),
    )
    const { result } = renderHook(() => useSaludAnimal())

    const outcome = await result.current.create({ ...RECORD, _uuid: '' })

    expect(outcome.doseShortage).toBeNull()
  })

  it('works against a backend that says nothing about the dose', async () => {
    // No `dose_decreased`: that server discounted nothing for the dose, and this
    // client does not do it in its place.
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(201, { ...BACKEND_RECORD, ...NO_SUPPLY }),
    )
    const { result } = renderHook(() => useSaludAnimal())

    const outcome = await result.current.create({ ...RECORD, _uuid: '', ...NO_SUPPLY })

    expect(outcome.success).toBe(true)
    expect(outcome.doseShortage).toBeNull()
    expect(doseDecreasedOf(outcome.success ? outcome.data : null)).toBeNull()
    expect(writes()).toEqual(['/api/v1/health/vaccines/'])
    // Nothing moved, so there is no stock to pull either.
    const urls = vi.mocked(fetchWithAuth).mock.calls.map(([url]) => String(url))
    expect(urls.some((url) => /stock|\/sync\//.test(url))).toBe(false)
  })

  it('reads no supply_decreased from a response without one', () => {
    expect(supplyDecreasedOf(BACKEND_RECORD)).toBeNull()
    expect(supplyDecreasedOf(null)).toBeNull()
    expect(supplyDecreasedOf(undefined)).toBeNull()
  })
})

describe('the next dose and the applied dose', () => {
  it('refuses a next dose before the day of the application', () => {
    expect(isNextDoseBeforeApplied('2026-03-10', '2026-03-09')).toBe(true)
    expect(isNextDoseBeforeApplied('2026-03-10T08:30:00-05:00', '2026-03-09')).toBe(true)
  })

  it('accepts the same day and any later one', () => {
    expect(isNextDoseBeforeApplied('2026-03-10', '2026-03-10')).toBe(false)
    expect(isNextDoseBeforeApplied('2026-03-10T23:30:00', '2026-03-10')).toBe(false)
    expect(isNextDoseBeforeApplied('2026-03-10', '2027-03-10')).toBe(false)
  })

  it('leaves an empty or unreadable date to the rules that own it', () => {
    expect(isNextDoseBeforeApplied('', '2026-03-09')).toBe(false)
    expect(isNextDoseBeforeApplied('2026-03-10', '')).toBe(false)
    expect(isNextDoseBeforeApplied('2026-03-10', '—')).toBe(false)
    expect(isNextDoseBeforeApplied('10/03/2026', '2026-03-09')).toBe(false)
  })

  it('says it with the words of the backend', () => {
    expect(NEXT_DOSE_BEFORE_APPLIED_MSG).toBe(
      'La fecha de la próxima dosis no puede ser anterior a la fecha de aplicación.',
    )
  })
})

describe('loading the veterinarians', () => {
  const VETS_CACHE_KEY = 'terracore_vets_cache'
  const vetRow = { id: 'vet-1', code: 'USR-1', full_name: 'Ana Ruiz', position: 'Veterinario' }
  const cachedVet = { _uuid: 'vet-9', nombre: 'Luis Peña', position: 'Veterinario' }

  let bareFetch: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    localStorage.clear()
    bareFetch = vi.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    bareFetch.mockRestore()
  })

  it('goes through fetchWithAuth so an expired token is refreshed, not a bare fetch', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(jsonResponse(200, { results: [vetRow] }))

    const { result } = renderHook(() => useSaludAnimal())

    await waitFor(() => expect(result.current.vets).toHaveLength(1))
    expect(result.current.vets[0]).toMatchObject({ _uuid: 'vet-1', nombre: 'Ana Ruiz' })
    expect(fetchWithAuth).toHaveBeenCalledWith('/api/v1/auth/users/?position=veterinario')
    expect(bareFetch).not.toHaveBeenCalled()
    expect(JSON.parse(localStorage.getItem(VETS_CACHE_KEY) ?? '[]')).toHaveLength(1)
  })

  it('keeps the cached list when the server answers with an error', async () => {
    localStorage.setItem(VETS_CACHE_KEY, JSON.stringify([cachedVet]))
    vi.mocked(fetchWithAuth).mockResolvedValue(jsonResponse(401, { detail: 'Token expirado.' }))

    const { result } = renderHook(() => useSaludAnimal())

    await waitFor(() => expect(result.current.vets).toHaveLength(1))
    expect(result.current.vets[0]).toMatchObject({ _uuid: 'vet-9' })
    expect(result.current.error).toBeNull()
  })

  it('keeps the cached list when the request itself fails', async () => {
    localStorage.setItem(VETS_CACHE_KEY, JSON.stringify([cachedVet]))
    vi.mocked(fetchWithAuth).mockRejectedValue(new TypeError('Failed to fetch'))

    const { result } = renderHook(() => useSaludAnimal())

    await waitFor(() => expect(result.current.vets).toHaveLength(1))
    expect(result.current.vets[0]).toMatchObject({ _uuid: 'vet-9' })
    expect(result.current.error).toBeNull()
  })
})

describe('importing vaccine records from CSV', () => {
  it('posts to health/vaccines/import/ with the records wrapped', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(201, { status: 'SUCCESS', created: 2, message: '2 registros sanitarios...' }),
    )
    const rows = [
      {
        animal_code: 'BOV-001',
        vaccine_name: 'Aftosa',
        applied_at: '2025-03-14',
        expires_at: '2026-03-14',
      },
    ]

    const result = await importVacunas(rows)

    expect(fetchWithAuth).toHaveBeenCalledWith(
      '/api/v1/health/vaccines/import/',
      expect.objectContaining({ method: 'POST' }),
    )
    expect(JSON.parse(String(vi.mocked(fetchWithAuth).mock.calls[0][1]?.body))).toEqual({
      records: rows,
    })
    expect(result).toEqual({ status: 'SUCCESS', created: 2, message: '2 registros sanitarios...' })
  })

  it('returns the VALIDATION_FAILED body instead of throwing on a 400', async () => {
    const failure = {
      status: 'VALIDATION_FAILED',
      total_rows: 1,
      error_count: 1,
      error_rows: [1],
      errors: [{ row: 1, fields: { animal: ["Campo 'Animal': 'BOV-999' no existe en tu finca"] } }],
      message: 'Archivo contiene errores en 1 filas. Por favor corrige y vuelve a intentar.',
    }
    vi.mocked(fetchWithAuth).mockResolvedValue(jsonResponse(400, failure))

    const result = await importVacunas([
      {
        animal_code: 'BOV-999',
        vaccine_name: 'Aftosa',
        applied_at: '2025-03-14',
        expires_at: '2026-03-14',
      },
    ])

    expect(result).toEqual(failure)
  })

  it('throws on an unrelated error response', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(500, { detail: 'Tenant no identificado.' }),
    )

    await expect(
      importVacunas([
        {
          animal_code: 'BOV-001',
          vaccine_name: 'Aftosa',
          applied_at: '2025-03-14',
          expires_at: '2026-03-14',
        },
      ]),
    ).rejects.toThrow('Tenant no identificado.')
  })
})

describe('editing a vaccination', () => {
  it('leaves the create-only insumo fields out of the payload', () => {
    const payload = toBackendUpdate(RECORD, true)
    expect(payload).not.toHaveProperty('supply_used')
    expect(payload).not.toHaveProperty('quantity_used')
    expect(payload).toMatchObject({ responsible: 'user-1', treatment_cost: '25000' })
  })

  it('also leaves responsible out for a non-admin', () => {
    expect(toBackendUpdate(RECORD, false)).not.toHaveProperty('responsible')
  })

  it('PATCHes without the insumo fields', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(jsonResponse(200, BACKEND_RECORD))
    const { result } = renderHook(() => useSaludAnimal())

    await result.current.update({ ...RECORD, resultado: 'pendiente' }, true)

    const patch = vi.mocked(fetchWithAuth).mock.calls.find(([, init]) => init?.method === 'PATCH')
    expect(patch?.[0]).toBe('/api/v1/health/vaccines/rec-1/')
    const body = JSON.parse(String(patch?.[1]?.body))
    expect(body).not.toHaveProperty('supply_used')
    expect(body).not.toHaveProperty('quantity_used')
    expect(body.result).toBe('pendiente')
  })
})

describe('applied_at', () => {
  beforeEach(() => {
    vi.stubEnv('TZ', 'America/Bogota')
    return () => {
      vi.unstubAllEnvs()
    }
  })

  it('shows the same wall clock for the API offset, UTC and a local unsynced row', () => {
    expect(fmtDateTime('2026-01-20T08:30:00-05:00')).toBe('20/01/2026 08:30')
    expect(fmtDateTime('2026-01-20T08:30:00.123456-05:00')).toBe('20/01/2026 08:30')
    expect(fmtDateTime('2026-01-20T13:30:00Z')).toBe('20/01/2026 08:30')
    expect(fmtDateTime('2026-01-20T08:30:00')).toBe('20/01/2026 08:30')
    expect(fmtDateTime('2026-01-20')).toBe('20/01/2026')
  })
})

describe('AnimalDetailModal', () => {
  it('asks the API for the vaccines of that animal with animal_id', async () => {
    vi.mocked(fetchAllPages).mockResolvedValue([])
    const animal = {
      _uuid: 'ani-1',
      id: 'BOV-001',
      nombre: 'Lucera',
      tipo: 'Bovino',
      raza: 'Holstein',
      nacimiento: '2020-01-15',
      peso: 500,
      salud: 'Saludable',
      ubicacion: '',
    } as Animal

    render(<AnimalDetailModal animal={animal} isOpen onClose={() => {}} />)

    await waitFor(() => expect(fetchAllPages).toHaveBeenCalled())
    const url = String(vi.mocked(fetchAllPages).mock.calls[0][0])
    expect(url).toContain('animal_id=ani-1')
    expect(url).not.toMatch(/[?&]animal=/)
  })
})
