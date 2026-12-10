import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  fetchAllPages: vi.fn(),
  getStoredToken: () => null,
}))

import { db } from '@/lib/db'
import { fetchWithAuth } from '@/services/auth'
import { importAnimales, patchAnimalNote } from '@/features/animales/animalesService'
import { adjustStock, importInsumos, queueStockAdjustment } from '@/features/insumos/insumosService'
import { importHerramientas } from '@/features/herramientas/herramientasService'
import { importLotes } from '@/features/produccion/produccionService'
import { importVacunas } from '@/features/salud-animal/saludService'
import { importCrops } from '@/features/cultivos/cultivosService'
import { jsonResponse, resetFakeDb, type FakeDb } from '@/test/fakeDexie'
import type { Animal } from '@/features/animales/types'
import type { Insumo } from '@/features/insumos/types'
import type { Herramienta } from '@/features/herramientas/types'
import type { LoteProd } from '@/features/produccion/types'

const fake = db as unknown as FakeDb

function goOffline() {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
}

async function queued(model: string) {
  return (await fake.outbox.toArray()).filter((e) => e.model === model)
}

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
  facility: 'f-1',
}

beforeEach(() => {
  resetFakeDb(fake)
  vi.mocked(fetchWithAuth).mockReset()
})
afterEach(() => vi.restoreAllMocks())

describe('CSV imports without a connection', () => {
  it('animales: one pending creation per row, no request, and the result says the activity is covered', async () => {
    goOffline()

    const result = await importAnimales([ANIMAL, { ...ANIMAL, id: 'BOV-002', nombre: 'Rosa' }])

    expect(fetchWithAuth).not.toHaveBeenCalled()
    expect(result).toMatchObject({ status: 'OK', created: 2, activity_logged: true })
    const entries = await queued('animals')
    expect(entries.map((e) => e.operation)).toEqual(['create', 'create'])
    expect(entries[0].payload).toMatchObject({
      code: 'BOV-001',
      name: 'Lola',
      type: 'bovino',
      facility: 'f-1',
    })
    const rows = await fake.animals.toArray()
    expect(rows).toHaveLength(2)
    expect(rows.every((r) => r._dirty === true)).toBe(true)
  })

  it('animales: when the connection drops during the request the rows are saved instead', async () => {
    vi.mocked(fetchWithAuth).mockRejectedValue(new TypeError('Failed to fetch'))

    const result = await importAnimales([ANIMAL])

    expect(result).toMatchObject({ status: 'OK', created: 1 })
    expect(await queued('animals')).toHaveLength(1)
  })

  it('animales: online it still goes to the server and nothing is queued', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(201, { status: 'SUCCESS', created: 1, message: 'ok' }),
    )

    const result = await importAnimales([ANIMAL])

    expect(fetchWithAuth).toHaveBeenCalledWith(
      '/api/v1/animals/import/',
      expect.objectContaining({ method: 'POST' }),
    )
    expect(result).toMatchObject({ status: 'OK', created: 1 })
    expect(await fake.outbox.count()).toBe(0)
  })

  it('animales: a server refusal is shown, never queued', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(jsonResponse(403, { detail: 'No tienes permiso.' }))
    await expect(importAnimales([ANIMAL])).rejects.toThrow('No tienes permiso.')
    expect(await fake.outbox.count()).toBe(0)
  })

  it('insumos: keeps each row with its stock and marks the result as saved on the device', async () => {
    goOffline()
    const rows = [
      {
        _uuid: '',
        id: 'INS-1',
        nombre: 'Sal',
        categoria: 'Alimento',
        cantidad: 25,
        minimo: 2,
        unidad: 'kg',
        proveedor: '',
        ultimaCompra: '',
      },
    ] as unknown as Insumo[]

    const result = await importInsumos(rows, 'f-9')

    expect(result).toMatchObject({ created: 1, errors: [], total: 1, offline: true })
    const [entry] = await queued('supplies')
    expect(entry.payload).toMatchObject({ code: 'INS-1', quantity: '25', facility: 'f-9' })
  })

  it('herramientas: stamps the facility on screen on rows that have none', async () => {
    goOffline()
    const rows = [
      {
        _uuid: '',
        id: 'H-1',
        nombre: 'Pala',
        condicion: 'Bueno',
        ultimoMantenimiento: '',
        notas: '',
      },
      {
        _uuid: '',
        id: 'H-2',
        nombre: 'Azadón',
        condicion: 'Bueno',
        ultimoMantenimiento: '',
        notas: '',
        facility: 'f-own',
      },
    ] as unknown as Herramienta[]

    const result = await importHerramientas(rows, 'f-screen')

    expect(result.created).toBe(2)
    const entries = await queued('tools')
    expect(entries.map((e) => (e.payload as Record<string, unknown>).facility)).toEqual([
      'f-screen',
      'f-own',
    ])
  })

  it('produccion: saves each batch with its supply lines for /sync/ to discount', async () => {
    goOffline()
    const lote = {
      _uuid: '',
      id: '',
      fecha: '2026-09-01',
      producto: 'Leche',
      cantidad: 10,
      unidad: 'L',
      suppliesUsed: [{ name: 'Sal', quantity: 1, unit: 'kg', supply_id: 's-1' }],
      responsable: '',
      horas: null,
      costo: null,
      notas: '',
      facility: 'f-1',
    } as unknown as LoteProd

    const result = await importLotes([lote])

    expect(result).toMatchObject({ created: 1, errors: [] })
    const [entry] = await queued('production_batches')
    expect((entry.payload as Record<string, unknown>).supplies_used).toEqual([
      { name: 'Sal', quantity: 1, unit: 'kg', supply_id: 's-1' },
    ])
  })

  it('salud: resolves each animal code in Dexie and saves one record per row', async () => {
    goOffline()
    await fake.animals.put({ id: 'uuid-1', code: 'BOV-001' })

    const result = await importVacunas([
      {
        animal_code: 'bov-001',
        vaccine_name: 'Aftosa',
        applied_at: '2026-09-01',
        expires_at: '2027-03-01',
        dose: '2',
        unit: 'ml',
      },
    ])

    expect(result).toMatchObject({ status: 'SUCCESS', created: 1, activity_logged: true })
    const [entry] = await queued('vaccine_records')
    expect(entry.payload).toMatchObject({ animal: 'uuid-1', vaccine_name: 'Aftosa', dose: '2' })
    expect(entry.payload).not.toHaveProperty('animal_code')
  })

  it('salud: an imported history never takes its dose out of the stock of today', async () => {
    goOffline()
    await fake.animals.put({ id: 'uuid-1', code: 'BOV-001' })
    await fake.supplies.put({
      id: 'vac-1',
      name: 'Aftosa',
      category: 'vacuna',
      quantity: '10.000',
      deleted_at: null,
    })

    await importVacunas([
      {
        animal_code: 'BOV-001',
        vaccine_name: 'Aftosa',
        applied_at: '2025-03-14',
        expires_at: '2026-03-14',
        dose: '2',
        unit: 'ml',
      },
    ])

    // The row enters `/sync/` as a creation: this tells the server to leave the
    // dose alone, as the online import does, and nothing is shown discounted.
    const [entry] = await queued('vaccine_records')
    expect(entry.payload).toMatchObject({ skip_dose_discount: true })
    expect(await fake.local_effects.count()).toBe(0)
  })

  it('salud: an animal that is not on this device fails the whole file with the row error, like the server', async () => {
    goOffline()
    await fake.animals.put({ id: 'uuid-1', code: 'BOV-001' })

    const result = await importVacunas([
      {
        animal_code: 'BOV-001',
        vaccine_name: 'Aftosa',
        applied_at: '2026-09-01',
        expires_at: '2027-03-01',
      },
      {
        animal_code: 'NADA',
        vaccine_name: 'Aftosa',
        applied_at: '2026-09-01',
        expires_at: '2027-03-01',
      },
    ])

    expect(result).toMatchObject({ status: 'VALIDATION_FAILED', error_count: 1, error_rows: [2] })
    expect(await fake.outbox.count()).toBe(0)
  })

  it('cultivos: the same offline path (covered in depth in cultivosService.test)', async () => {
    goOffline()
    const result = await importCrops([
      {
        code: 'CAC-001',
        type: 'bebidas',
        name: 'Cacao',
        location: 'Lote 1',
        variety: '',
        area_hectares: '1',
        planting_date: '2026-01-01',
        facility: 'f-1',
        note: '',
      },
    ])
    expect(result).toMatchObject({ status: 'SUCCESS', created: 1 })
    expect(await queued('crops')).toHaveLength(1)
  })
})

describe('stock and notes without a connection', () => {
  it('an offline adjustment keeps the stock this device knew as its base, once, across adjustments', async () => {
    goOffline()
    await fake.supplies.put({ id: 's-1', name: 'Sal', quantity: '10.00', version: 3 })

    const first = await adjustStock('s-1', 'salida', 4, 'uso')
    const second = await adjustStock('s-1', 'entrada', 1, 'compra')

    expect(fetchWithAuth).not.toHaveBeenCalled()
    expect(first.quantity).toBe(6)
    expect(second.quantity).toBe(7)
    expect((await fake.supplies.get('s-1'))?.quantity).toBe(7)
    const [entry] = await queued('supplies')
    expect(entry.payload).toMatchObject({ quantity: 7, quantity_base: 10, version: 3 })
    expect((entry.payload as Record<string, unknown>).adjustment_id).toBeTruthy()
  })

  it('never takes the stock below zero', async () => {
    await fake.supplies.put({ id: 's-1', quantity: '2.00', version: 1 })
    const result = await queueStockAdjustment('s-1', 'salida', 9)
    expect(result.quantity).toBe(0)
  })

  it('falls back to the device when the connection drops during the request', async () => {
    await fake.supplies.put({ id: 's-1', quantity: '5.00', version: 1 })
    vi.mocked(fetchWithAuth).mockRejectedValue(new TypeError('Failed to fetch'))

    const result = await adjustStock('s-1', 'entrada', 3, '')

    expect(result.quantity).toBe(8)
    expect(await queued('supplies')).toHaveLength(1)
  })

  it('an animal note is saved on the device and queued as an edit with the version it had', async () => {
    goOffline()
    await fake.animals.put({
      id: 'a-1',
      code: 'BOV-001',
      name: 'Lola',
      type: 'bovino',
      health_status: 'sano',
      version: 5,
    })

    const animal = await patchAnimalNote('a-1', 'Cojea de la pata derecha')

    expect(animal.note).toBe('Cojea de la pata derecha')
    const [entry] = await queued('animals')
    expect(entry).toMatchObject({ operation: 'update', record_id: 'a-1' })
    expect(entry.payload).toMatchObject({ note: 'Cojea de la pata derecha', version: 5 })
  })
})
