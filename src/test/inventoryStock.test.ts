import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'

// Supplies: stock follows the server's answer, quantity only moves through a
// stock movement, and the movements tab is one listing scoped to the facility.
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
vi.mock('@/lib/db', () => ({
  db: {
    supplies: { put: vi.fn(), update: vi.fn(), get: vi.fn(), delete: vi.fn() },
    // No provisional effects and nothing queued (`lib/localEffects.ts`).
    local_effects: { toArray: async () => [], get: vi.fn(), put: vi.fn(), delete: vi.fn() },
    outbox: { toArray: async () => [] },
  },
}))

import { fetchWithAuth, fetchAllPages } from '@/services/auth'
import { db } from '@/lib/db'
import {
  adjustStock,
  getAllStockMovements,
  invertStockMovement,
  toBackendUpdate,
  StockReason,
} from '@/features/insumos/insumosService'
import { getStockLevel, isLowStock } from '@/features/insumos/stock'
import { useInsumos } from '@/hooks/useInsumos'
import type { Insumo } from '@/features/insumos/types'

const supplies = db.supplies as unknown as Record<
  'put' | 'update' | 'get' | 'delete',
  ReturnType<typeof vi.fn>
>

function jsonResponse(status: number, body: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response
}

function sentBody(call = 0): Record<string, unknown> {
  const init = vi.mocked(fetchWithAuth).mock.calls[call][1] as RequestInit
  return JSON.parse(String(init.body))
}

const INSUMO: Insumo = {
  _uuid: 's-1',
  id: 'IN-1',
  nombre: 'Sal mineralizada',
  categoria: 'Suplementos',
  cantidad: 40,
  minimo: 10,
  unidad: 'kg',
  proveedor: '',
  ultimaCompra: '',
}

const MOVEMENT = {
  id: 'm-1',
  tipo: 'salida',
  cantidad: '5.00',
  cantidad_anterior: '40.00',
  cantidad_nueva: '35.00',
  reason: 'Producción registrada',
  nota: 'Lote LT-7',
  user_id: 'u-1',
  user_name: 'ana@finca.co',
  user_full_name: 'Ana',
  created_at: '2026-09-25T10:00:00Z',
}

beforeEach(() => {
  vi.mocked(fetchWithAuth).mockReset()
  vi.mocked(fetchAllPages).mockReset()
  for (const fn of Object.values(supplies)) fn.mockReset()
})

describe('stock level follows Supply.is_low_stock (quantity < min_quantity)', () => {
  it('is low only strictly below the minimum', () => {
    expect(isLowStock(9, 10)).toBe(true)
    expect(isLowStock(10, 10)).toBe(false)
    expect(isLowStock(0, 0)).toBe(false)
  })

  it('marks as critical exactly what the backend calls low stock', () => {
    expect(getStockLevel(9, 10)).toBe('Crítico')
    expect(getStockLevel(0, 5)).toBe('Crítico')
    // At the minimum the backend does not flag it: early warning only.
    expect(getStockLevel(10, 10)).toBe('Bajo')
    expect(getStockLevel(15, 10)).toBe('Bajo')
    expect(getStockLevel(16, 10)).toBe('Suficiente')
    expect(getStockLevel(0, 0)).toBe('Suficiente')
  })
})

describe('adjustStock', () => {
  it('sends the note on a salida and stores the stock the server answered', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(200, {
        id: 's-1',
        cantidad_anterior: 40,
        cantidad_nueva: 35,
        movement: MOVEMENT,
      }),
    )

    const result = await adjustStock(
      's-1',
      'salida',
      5,
      'Lote LT-7',
      StockReason.PRODUCCION_REGISTRADA,
    )

    expect(vi.mocked(fetchWithAuth).mock.calls[0][0]).toBe(
      '/api/v1/inventory/supplies/s-1/decrease-stock/',
    )
    expect(sentBody()).toEqual({
      quantity: 5,
      reason: 'produccion_registrada',
      nota: 'Lote LT-7',
    })
    expect(supplies.update).toHaveBeenCalledWith('s-1', { quantity: 35 })
    expect(result.quantity).toBe(35)
    expect(result.movement?.nota).toBe('Lote LT-7')
  })

  it('stores the whole supply an entrada returns, last_purchase included', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(200, {
        supply: { id: 's-1', quantity: '52.00', last_purchase: '2026-09-25' },
        movement: { ...MOVEMENT, tipo: 'entrada', cantidad_nueva: '52.00' },
      }),
    )

    const result = await adjustStock('s-1', 'entrada', 12, 'Factura 12')

    expect(sentBody()).toEqual({ tipo: 'entrada', cantidad: 12, nota: 'Factura 12' })
    expect(supplies.update).toHaveBeenCalledWith('s-1', {
      quantity: 52,
      last_purchase: '2026-09-25',
    })
    expect(result.quantity).toBe(52)
  })

  it('leaves Dexie alone when the server rejects the movement', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(400, { detail: 'Stock insuficiente.', available: 2, requested: 5 }),
    )
    await expect(adjustStock('s-1', 'salida', 5, '')).rejects.toThrow('Stock insuficiente.')
    expect(supplies.update).not.toHaveBeenCalled()
  })
})

describe('invertStockMovement', () => {
  it('stores the stock the reverse left the supply with', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(201, { ...MOVEMENT, supply: 's-1', tipo: 'entrada', cantidad_nueva: '40.00' }),
    )
    await invertStockMovement('m-1')
    expect(supplies.update).toHaveBeenCalledWith('s-1', { quantity: 40 })
  })
})

describe('getAllStockMovements', () => {
  it('reads one listing scoped to the facility and maps each supply', async () => {
    vi.mocked(fetchAllPages).mockResolvedValue([
      {
        ...MOVEMENT,
        supply: 's-1',
        supply_name: 'Sal mineralizada',
        supply_code: 'IN-1',
        supply_unit: 'kg',
        supply_quantity: '35.00',
      },
    ])

    const rows = await getAllStockMovements('f-1')

    expect(fetchAllPages).toHaveBeenCalledTimes(1)
    expect(fetchAllPages).toHaveBeenCalledWith(
      '/api/v1/inventory/movements/?page_size=500&facility=f-1',
    )
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      id: 'm-1',
      supplyUuid: 's-1',
      supplyName: 'Sal mineralizada',
      supplyCode: 'IN-1',
      supplyUnit: 'kg',
      supplyQty: 35,
      userId: 'u-1',
      nota: 'Lote LT-7',
    })
  })

  it('asks for the consolidated listing when no facility is picked', async () => {
    vi.mocked(fetchAllPages).mockResolvedValue([])
    expect(await getAllStockMovements(null)).toEqual([])
    expect(fetchAllPages).toHaveBeenCalledWith('/api/v1/inventory/movements/?page_size=500')
  })

  it('falls back to one listing per supply of the facility on an older backend', async () => {
    vi.mocked(fetchAllPages).mockImplementation(async (url: string) => {
      if (url.startsWith('/api/v1/inventory/movements/')) return [MOVEMENT]
      if (url.startsWith('/api/v1/inventory/supplies/?'))
        return [
          {
            id: 's-1',
            code: 'IN-1',
            name: 'Sal mineralizada',
            category: 'suplementos',
            quantity: '35.00',
            min_quantity: '10.00',
            unit: 'kg',
            supplier: '',
            last_purchase: null,
            is_low_stock: false,
          },
        ]
      if (url === '/api/v1/inventory/supplies/s-1/movements/') return [MOVEMENT]
      throw new Error(`unexpected ${url}`)
    })

    const rows = await getAllStockMovements('f-1')

    expect(fetchAllPages).toHaveBeenCalledWith('/api/v1/inventory/supplies/?facility=f-1')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ supplyUuid: 's-1', supplyName: 'Sal mineralizada' })
  })
})

describe('supply writes', () => {
  it('an update never carries quantity', () => {
    const body = toBackendUpdate(INSUMO)
    expect(body).not.toHaveProperty('quantity')
    expect(body).toMatchObject({ name: 'Sal mineralizada', min_quantity: '10' })
  })

  it('creates the supply with its stock in a single request', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(201, { id: 's-1', quantity: '40.00', name: 'Sal mineralizada' }),
    )
    const { result } = renderHook(() => useInsumos())

    await result.current.create(INSUMO)

    expect(fetchWithAuth).toHaveBeenCalledTimes(1)
    expect(sentBody()).toMatchObject({ name: 'Sal mineralizada', quantity: '40' })
    expect(supplies.put).toHaveBeenCalledWith(
      expect.objectContaining({ id: 's-1', quantity: '40.00' }),
    )
  })

  it('edits without sending the local quantity', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(200, { id: 's-1', quantity: '35.00', name: 'Sal' }),
    )
    const { result } = renderHook(() => useInsumos())

    await result.current.update({ ...INSUMO, nombre: 'Sal' })

    expect(vi.mocked(fetchWithAuth).mock.calls[0][0]).toBe('/api/v1/inventory/supplies/s-1/')
    expect(sentBody()).not.toHaveProperty('quantity')
    expect(sentBody()).toMatchObject({ name: 'Sal' })
    // Dexie takes the server's row, stock included.
    expect(supplies.put).toHaveBeenCalledWith(expect.objectContaining({ quantity: '35.00' }))
  })
})
