import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

vi.mock('@/lib/db', async () => (await import('./fakeDexie')).fakeDbModule())
vi.mock('dexie-react-hooks', async () => (await import('./liveQuery')).liveQueryModule())
const ctx = vi.hoisted(() => ({
  facilityId: null as string | null,
  facilities: [] as unknown[],
}))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({
    facilityId: ctx.facilityId,
    facilities: ctx.facilities,
    loading: false,
    setFacilityId: vi.fn(),
    activeFacility: null,
  }),
}))
const online = vi.hoisted(() => ({ value: false }))
vi.mock('@/hooks/useOnlineStatus', () => ({ useOnlineStatus: () => online.value }))
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  fetchAllPages: vi.fn(),
  getStoredToken: () => null,
}))

import { db } from '@/lib/db'
import { fetchWithAuth } from '@/services/auth'
import { useAnimales } from '@/hooks/useAnimales'
import { useCultivos } from '@/hooks/useCultivos'
import { useHerramientas } from '@/hooks/useHerramientas'
import { useInsumos } from '@/hooks/useInsumos'
import { useProduccion } from '@/hooks/useProduccion'
import { useLosses, usePurchases } from '@/hooks/useFinance'
import { importAnimales } from '@/features/animales/animalesService'
import { importInsumos } from '@/features/insumos/insumosService'
import { importHerramientas } from '@/features/herramientas/herramientasService'
import { importLotes } from '@/features/produccion/produccionService'
import { importCrops } from '@/features/cultivos/cultivosService'
import { FACILITY_REQUIRED_EVENT, FacilityRequiredError } from '@/lib/facilityGuard'
import { resetFakeDb, type FakeDb } from './fakeDexie'
import type { Animal } from '@/features/animales/types'
import type { Insumo } from '@/features/insumos/types'
import type { Herramienta } from '@/features/herramientas/types'
import type { LoteProd } from '@/features/produccion/types'
import type { CropDraft } from '@/features/cultivos/types'

const fake = db as unknown as FakeDb

const facility = (id: string, name = id, is_active = true) => ({
  id,
  name,
  type: 'farm',
  address: '',
  is_active,
  created_at: '',
})

const ANIMAL: Animal = {
  _uuid: '',
  id: 'BOV-001',
  nombre: 'Lola',
  tipo: 'Bovino',
  raza: 'Holstein',
  nacimiento: '2024-01-01',
  peso: 450,
  salud: 'Saludable',
  ubicacion: 'Corral 1',
  facility: null,
}
const INSUMO = {
  _uuid: '',
  id: 'INS-1',
  nombre: 'Sal',
  categoria: 'Alimento',
  cantidad: 5,
  unidad: 'kg',
  minimo: 1,
  costo: 10,
} as unknown as Insumo
const HERRAMIENTA = {
  _uuid: '',
  id: 'HER-1',
  nombre: 'Pala',
  estado: 'Bueno',
} as unknown as Herramienta
const LOTE = {
  _uuid: '',
  id: 'LOT-1',
  fecha: '2026-01-10',
  tipo: 'Leche',
  cantidad: 10,
  unidad: 'L',
} as unknown as LoteProd
const CROP: CropDraft = {
  code: 'CAC-001',
  type: 'bebidas',
  name: 'Cacao',
  location: 'Lote 1',
  variety: '',
  area_hectares: '1.00',
  planting_date: '2026-02-01',
  status: 'activo',
  facility: null,
  note: '',
}

let announced: Array<{ reason: string }> = []
const onRequired = (e: Event) => announced.push((e as CustomEvent).detail)

beforeEach(() => {
  resetFakeDb(fake)
  vi.mocked(fetchWithAuth).mockReset()
  ctx.facilityId = null
  ctx.facilities = []
  online.value = false
  announced = []
  window.addEventListener(FACILITY_REQUIRED_EVENT, onRequired)
})
afterEach(() => {
  window.removeEventListener(FACILITY_REQUIRED_EVENT, onRequired)
  vi.restoreAllMocks()
})

const creators: Array<[string, () => () => Promise<unknown>]> = [
  ['animales', () => renderHook(() => useAnimales()).result.current.create.bind(null, ANIMAL)],
  ['cultivos', () => renderHook(() => useCultivos()).result.current.create.bind(null, CROP)],
  [
    'herramientas',
    () => renderHook(() => useHerramientas()).result.current.create.bind(null, HERRAMIENTA),
  ],
  ['insumos', () => renderHook(() => useInsumos()).result.current.create.bind(null, INSUMO)],
  ['produccion', () => renderHook(() => useProduccion()).result.current.create.bind(null, LOTE)],
  [
    'compras',
    () =>
      renderHook(() => usePurchases()).result.current.create.bind(null, {
        supplier: null,
        date: '2026-01-10',
        invoiceNumber: '',
        status: 'pagada',
        facility: null,
        notes: '',
        items: [],
      } as never),
  ],
  [
    'perdidas',
    () =>
      renderHook(() => useLosses()).result.current.create.bind(null, {
        cause: 'mortalidad',
        description: 'x',
        estimatedValue: 1,
        occurredAt: '2026-01-10',
        facility: null,
      } as never),
  ],
]

describe('creating without a facility', () => {
  it.each(creators)(
    '%s: refused with the first-facility dialog, nothing queued',
    async (_n, make) => {
      const create = make()
      await act(async () => {
        await expect(create()).rejects.toBeInstanceOf(FacilityRequiredError)
      })
      expect(announced).toEqual([{ reason: 'none' }])
      expect(await fake.outbox.count()).toBe(0)
      expect(fetchWithAuth).not.toHaveBeenCalled()
    },
  )

  it('asks to choose when there are several facilities and the header is on "all"', async () => {
    ctx.facilities = [facility('f1'), facility('f2')]
    const { result } = renderHook(() => useHerramientas())
    await act(async () => {
      await expect(result.current.create(HERRAMIENTA)).rejects.toMatchObject({ reason: 'choose' })
    })
    expect(announced).toEqual([{ reason: 'choose' }])
    expect(await fake.outbox.count()).toBe(0)
  })

  it('saves into the only facility, offline, when the header picker is hidden', async () => {
    ctx.facilities = [facility('f-only')]
    const { result } = renderHook(() => useHerramientas())
    await act(async () => {
      await result.current.create(HERRAMIENTA)
    })
    const entries = await fake.outbox.toArray()
    expect(entries).toHaveLength(1)
    expect(entries[0].payload).toMatchObject({ facility: 'f-only' })
    expect(announced).toEqual([])
  })

  it('saves into the facility picked in the header', async () => {
    ctx.facilities = [facility('f1'), facility('f2')]
    ctx.facilityId = 'f2'
    const { result } = renderHook(() => useAnimales())
    await act(async () => {
      await result.current.create(ANIMAL)
    })
    expect((await fake.outbox.toArray())[0].payload).toMatchObject({ facility: 'f2' })
  })

  it('an inactive facility does not count as one to write to', async () => {
    ctx.facilities = [facility('f-off', 'Cerrada', false)]
    const { result } = renderHook(() => useHerramientas())
    await act(async () => {
      await expect(result.current.create(HERRAMIENTA)).rejects.toMatchObject({ reason: 'none' })
    })
  })
})

describe('CSV imports without a facility', () => {
  const imports: Array<[string, () => Promise<unknown>]> = [
    ['animales', () => importAnimales([ANIMAL])],
    ['insumos', () => importInsumos([INSUMO], null)],
    ['herramientas', () => importHerramientas([HERRAMIENTA], null)],
    ['produccion', () => importLotes([LOTE])],
    ['cultivos', () => importCrops([CROP])],
  ]

  it.each(imports)(
    '%s: refused before any request or outbox entry, online or offline',
    async (_n, run) => {
      for (const onLine of [true, false]) {
        vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(onLine)
        await expect(run()).rejects.toBeInstanceOf(FacilityRequiredError)
      }
      expect(fetchWithAuth).not.toHaveBeenCalled()
      expect(await fake.outbox.count()).toBe(0)
    },
  )

  it('a file whose rows carry a facility still queues offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await importAnimales([{ ...ANIMAL, facility: 'f1' }])
    expect((await fake.outbox.toArray())[0].payload).toMatchObject({ facility: 'f1' })
  })

  it('the facility of the screen stamps tools and supplies', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await importHerramientas([HERRAMIENTA], 'f9')
    expect((await fake.outbox.toArray())[0].payload).toMatchObject({ facility: 'f9' })
  })
})
