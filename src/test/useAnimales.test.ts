import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'

// Same mocking shape as rejectedWrites.test.ts: useAnimales talks to Dexie,
// fetchWithAuth and the outbox, none of which exist in this environment.
vi.mock('dexie-react-hooks', () => ({ useLiveQuery: () => [] }))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({ facilityId: null }),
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

import { fetchWithAuth } from '@/services/auth'
import { db } from '@/lib/db'
import { useAnimales, applyAnimalFilters } from '@/hooks/useAnimales'
import { patchAnimalNote } from '@/features/animales/animalesService'
import type { BackendAnimal } from '@/features/animales/types'

type MockTable = Record<
  'put' | 'update' | 'get' | 'delete' | 'bulkDelete',
  ReturnType<typeof vi.fn>
>
const animals = db.animals as unknown as MockTable

function jsonResponse(status: number, body: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response
}

function animal(overrides: Partial<BackendAnimal> = {}): BackendAnimal {
  return {
    id: 'id-1',
    code: 'A1',
    name: 'Lola',
    type: 'bovino',
    breed: 'Holstein',
    birth_date: '2020-01-15',
    weight_kg: '500.00',
    health_status: 'sano',
    location: 'Establo Norte',
    purchase_price: '2000000.00',
    created_at: '2026-09-10T12:00:00Z',
    note: '',
    ...overrides,
  }
}

const p = (query: string) => new URLSearchParams(query)

beforeEach(() => {
  vi.mocked(fetchWithAuth).mockReset()
  for (const fn of Object.values(animals)) fn.mockReset()
})

// ── applyAnimalFilters: same semantics as back/animals/services.py, applied
// to the rows Dexie holds instead of a queryset ───────────────────────────

describe('applyAnimalFilters', () => {
  it('returns every row when there are no params', () => {
    const rows = [animal({ code: 'A1' }), animal({ code: 'A2' })]
    expect(applyAnimalFilters(rows, p(''))).toHaveLength(2)
  })

  it('search matches across name, code, breed and location (multicampo)', () => {
    const byName = animal({ code: 'X1', name: 'Lola' })
    const byCode = animal({ code: 'LOLA-1', name: 'Otro' })
    const byBreed = animal({ code: 'X3', name: 'Otro', breed: 'Lola Cross' })
    const byLocation = animal({ code: 'X4', name: 'Otro', breed: 'Otra', location: 'Corral Lola' })
    const none = animal({ code: 'X5', name: 'Nada', breed: 'Nada', location: 'Nada' })
    const rows = [byName, byCode, byBreed, byLocation, none]
    expect(applyAnimalFilters(rows, p('search=lola'))).toEqual([
      byName,
      byCode,
      byBreed,
      byLocation,
    ])
  })

  it('a multi-word search (the page joins the search box and column filters with a space) requires every term in some field', () => {
    const match = animal({ code: 'ID1', name: 'Bella' })
    const missingTerm = animal({ code: 'ID1', name: 'Otro' })
    const rows = [match, missingTerm]
    const result = applyAnimalFilters(rows, p('search=' + encodeURIComponent('id1 bella')))
    expect(result).toEqual([match])
  })

  it('type is multi-valued (OR within the field)', () => {
    const bovino = animal({ code: 'T1', type: 'bovino' })
    const porcino = animal({ code: 'T2', type: 'porcino' })
    const equino = animal({ code: 'T3', type: 'equino' })
    const params = new URLSearchParams()
    params.append('type', 'bovino')
    params.append('type', 'porcino')
    expect(applyAnimalFilters([bovino, porcino, equino], params)).toEqual([bovino, porcino])
  })

  it('health_status is multi-valued (OR within the field)', () => {
    const sano = animal({ code: 'H1', health_status: 'sano' })
    const enfermo = animal({ code: 'H2', health_status: 'enfermo' })
    const fallecido = animal({ code: 'H3', health_status: 'fallecido' })
    const params = new URLSearchParams()
    params.append('health_status', 'sano')
    params.append('health_status', 'enfermo')
    expect(applyAnimalFilters([sano, enfermo, fallecido], params)).toEqual([sano, enfermo])
  })

  it('location is multi-valued icontains, OR-ed', () => {
    const norte = animal({ code: 'L1', location: 'Establo Norte' })
    const sur = animal({ code: 'L2', location: 'Establo Sur' })
    const gallinero = animal({ code: 'L3', location: 'Gallinero' })
    const params = new URLSearchParams()
    params.append('location', 'norte')
    params.append('location', 'gallinero')
    expect(applyAnimalFilters([norte, sur, gallinero], params)).toEqual([norte, gallinero])
  })

  it('breed is multi-valued icontains, OR-ed', () => {
    const holstein = animal({ code: 'B1', breed: 'Holstein' })
    const jersey = animal({ code: 'B2', breed: 'Jersey' })
    expect(applyAnimalFilters([holstein, jersey], p('breed=holst'))).toEqual([holstein])
  })

  it('weight range is inclusive on both ends', () => {
    const low = animal({ code: 'W1', weight_kg: '300.00' })
    const mid = animal({ code: 'W2', weight_kg: '400.00' })
    const high = animal({ code: 'W3', weight_kg: '700.00' })
    expect(applyAnimalFilters([low, mid, high], p('weight_min=300&weight_max=400'))).toEqual([
      low,
      mid,
    ])
  })

  it('purchase price range is inclusive, using purchase_price_min/max (the names the page sends)', () => {
    const cheap = animal({ code: 'P1', purchase_price: '1000000.00' })
    const mid = animal({ code: 'P2', purchase_price: '2000000.00' })
    const pricey = animal({ code: 'P3', purchase_price: '5000000.00' })
    expect(
      applyAnimalFilters(
        [cheap, mid, pricey],
        p('purchase_price_min=1000000&purchase_price_max=2000000'),
      ),
    ).toEqual([cheap, mid])
  })

  it('also accepts price_min/max, the backend REST names', () => {
    const cheap = animal({ code: 'P4', purchase_price: '1000000.00' })
    const pricey = animal({ code: 'P5', purchase_price: '5000000.00' })
    expect(applyAnimalFilters([cheap, pricey], p('price_min=2000000'))).toEqual([pricey])
  })

  it('birth_date range is inclusive', () => {
    const jan = animal({ code: 'D1', birth_date: '2020-01-01' })
    const jun = animal({ code: 'D2', birth_date: '2020-06-01' })
    const dec = animal({ code: 'D3', birth_date: '2020-12-01' })
    expect(
      applyAnimalFilters([jan, jun, dec], p('birth_date_min=2020-01-01&birth_date_max=2020-06-01')),
    ).toEqual([jan, jun])
  })

  it('created_month filters by the YYYY-MM of created_at', () => {
    const sep = animal({ code: 'C1', created_at: '2026-09-10T12:00:00Z' })
    const oct = animal({ code: 'C2', created_at: '2026-10-01T00:00:00Z' })
    expect(applyAnimalFilters([sep, oct], p('created_month=2026-09'))).toEqual([sep])
  })

  it('new_month is an alias for created_month of the current month', () => {
    const thisMonth = animal({ code: 'N1', created_at: new Date().toISOString() })
    const lastYear = animal({ code: 'N2', created_at: '2020-01-01T00:00:00Z' })
    expect(applyAnimalFilters([thisMonth, lastYear], p('new_month=true'))).toEqual([thisMonth])
  })

  it('exclude_dead drops fallecido', () => {
    const sano = animal({ code: 'E1', health_status: 'sano' })
    const fallecido = animal({ code: 'E2', health_status: 'fallecido' })
    expect(applyAnimalFilters([sano, fallecido], p('exclude_dead=true'))).toEqual([sano])
  })

  it('orders by a text field, ascending and descending', () => {
    const beta = animal({ code: 'A2', name: 'Beta' })
    const alfa = animal({ code: 'A1', name: 'Alfa' })
    expect(applyAnimalFilters([beta, alfa], p('ordering=name'))).toEqual([alfa, beta])
    expect(applyAnimalFilters([beta, alfa], p('ordering=-name'))).toEqual([beta, alfa])
  })

  it('orders numeric fields (weight_kg, purchase_price) as numbers, not text', () => {
    const w9 = animal({ code: 'W9', weight_kg: '9.00' })
    const w10 = animal({ code: 'W10', weight_kg: '10.00' })
    // A text sort would put "10.00" before "9.00".
    expect(applyAnimalFilters([w10, w9], p('ordering=weight_kg'))).toEqual([w9, w10])
  })

  it('filters by the acquisition and exit columns, like the backend', () => {
    const sold = animal({
      code: 'A1',
      acquired_at: '2024-01-01',
      exit_reason: 'venta',
      exited_at: '2026-03-01',
      sale_value: '2000000.00',
    })
    const other = animal({
      code: 'A2',
      acquired_at: '2025-06-01',
      exit_reason: 'otro',
      exited_at: '2026-05-01',
    })
    expect(applyAnimalFilters([sold, other], p('acquired_at_min=2025-01-01'))).toEqual([other])
    expect(applyAnimalFilters([sold, other], p('exited_at_max=2026-04-01'))).toEqual([sold])
    expect(applyAnimalFilters([sold, other], p('sale_value_min=1000000'))).toEqual([sold])
    expect(applyAnimalFilters([sold, other], p('exit_reason=otro'))).toEqual([other])
    expect(applyAnimalFilters([other, sold], p('ordering=-sale_value'))).toEqual([sold, other])
  })

  it('orders by the mother name, the way the Madre column shows her', () => {
    const zoe = animal({ id: 'm1', code: 'A-001', name: 'Zoe' })
    const ana = animal({ id: 'm2', code: 'A-002', name: 'Ana' })
    const calfOfZoe = animal({ id: 'c1', code: 'A-003', mother: 'm1' })
    const calfOfAna = animal({ id: 'c2', code: 'A-004', mother: 'm2' })
    const rows = [zoe, ana, calfOfZoe, calfOfAna]
    const sorted = applyAnimalFilters(rows, p('ordering=mother__name')).filter((a) => a.mother)
    expect(sorted).toEqual([calfOfAna, calfOfZoe])
  })
})

// ── bulk-delete: the hook surfaces the server's deleted_count/message ─────

describe('useAnimales().bulkDelete', () => {
  it('returns the server deleted_count and message instead of discarding them', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(200, { deleted_count: 2, message: '2 animales eliminados' }),
    )
    const { result } = renderHook(() => useAnimales())

    const response = await result.current.bulkDelete(['a-1', 'a-2'])
    expect(response).toEqual({ deleted_count: 2, message: '2 animales eliminados' })
    expect(animals.bulkDelete).toHaveBeenCalledWith(['a-1', 'a-2'])
  })
})

// ── PATCH note: the response now lands in Dexie, not just in the return value ─

describe('patchAnimalNote', () => {
  it('writes the server response to Dexie so the list reflects it immediately', async () => {
    const serverRecord = animal({ id: 'a-1', note: 'Nota guardada' })
    vi.mocked(fetchWithAuth).mockResolvedValue(jsonResponse(200, serverRecord))
    // The row the list reads: Dexie holds the server's copy once the PATCH lands.
    animals.get.mockResolvedValue(serverRecord)

    const result = await patchAnimalNote('a-1', 'Nota guardada')

    expect(result.note).toBe('Nota guardada')
    expect(animals.put).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'a-1', note: 'Nota guardada', _dirty: false }),
    )
  })

  it('does not touch Dexie when the server rejects the PATCH', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(403, { detail: 'No tienes permiso para realizar esta acción.' }),
    )

    await expect(patchAnimalNote('a-1', 'x')).rejects.toThrow(
      'No tienes permiso para realizar esta acción.',
    )
    expect(animals.put).not.toHaveBeenCalled()
  })
})

describe('the Sede column filter', () => {
  it('keeps only the animals of the chosen sedes', async () => {
    const { applyAnimalFilters } = await import('@/hooks/useAnimales')
    const rows = [
      { id: 'a', facility: 'f-1' },
      { id: 'b', facility: 'f-2' },
      { id: 'c', facility: null },
    ] as unknown as Parameters<typeof applyAnimalFilters>[0]
    const out = applyAnimalFilters(rows, new URLSearchParams('facility_in=f-2'))
    expect(out.map((r) => r.id)).toEqual(['b'])
  })
})
