import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
vi.mock('dexie-react-hooks', async () => (await import('@/test/liveQuery')).liveQueryModule())
vi.mock('@/hooks/useOnlineStatus', () => ({ useOnlineStatus: () => false }))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({ facilityId: 'f-1', facilities: [] }),
}))
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  getStoredToken: () => null,
}))

import { db } from '@/lib/db'
import {
  availableToSell,
  outstandingFor,
  paymentFromBackend,
  paymentToBackend,
  saleTotal,
} from '@/features/finance/moneyService'
import { localFigureDetail } from '@/features/finance/figureDetail'
import { periodRange } from '@/features/finance/summaryPeriod'
import { usePayments, useSales } from '@/hooks/useMoneyRecords'
import type { LocalSnapshot } from '@/lib/localMetrics'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb

beforeEach(() => resetFakeDb(fake))
afterEach(() => vi.clearAllMocks())

describe('balances and what a batch has left', () => {
  const payments = [
    paymentFromBackend({
      id: 'p1',
      direction: 'cobro',
      facility: 'f-1',
      sale: 's1',
      expense: null,
      purchase: null,
      date: '2026-11-02',
      amount: '30000',
      method: 'efectivo',
    }),
  ]

  it('subtracts the payments of the record and never goes below zero', () => {
    expect(outstandingFor(100000, payments, 's1')).toBe(70000)
    expect(outstandingFor(20000, payments, 's1')).toBe(0)
    expect(outstandingFor(5000, payments, 'other')).toBe(5000)
  })

  it('takes the live sales of the batch out of its quantity, except the one being edited', () => {
    const sales = [
      { id: 'a', batch: 'b1', quantity: 40 },
      { id: 'b', batch: 'b1', quantity: 10.5 },
      { id: 'c', batch: 'b2', quantity: 99 },
    ]
    expect(availableToSell(100, sales, 'b1')).toBe(49.5)
    expect(availableToSell(100, sales, 'b1', 'a')).toBe(89.5)
  })

  it('totals a sale to the cent and sends a payment with exactly one record', () => {
    expect(saleTotal(3, 1234.567)).toBe(3703.7)
    expect(
      paymentToBackend({
        target: 'expense',
        targetId: 'e1',
        date: '2026-11-02',
        amount: 5,
        method: 'transferencia',
        notes: ' ',
      }),
    ).toEqual({
      sale: null,
      expense: 'e1',
      purchase: null,
      date: '2026-11-02',
      amount: '5',
      method: 'transferencia',
      notes: '',
    })
  })
})

describe('the period of the summary', () => {
  it('covers the month before, the year so far and a valid custom range', () => {
    const none = { from: '', to: '' }
    expect(periodRange('month', '2026-03-15', none)).toBeNull()
    expect(periodRange('last_month', '2026-03-15', none)).toEqual({
      start: '2026-02-01',
      end: '2026-02-28',
    })
    expect(periodRange('last_month', '2026-01-10', none)).toEqual({
      start: '2025-12-01',
      end: '2025-12-31',
    })
    expect(periodRange('year', '2026-03-15', none)).toEqual({
      start: '2026-01-01',
      end: '2026-03-15',
    })
    expect(periodRange('custom', '2026-03-15', { from: '2026-03-10', to: '2026-03-01' })).toBeNull()
  })
})

function snapshot(): LocalSnapshot {
  return {
    animals: [],
    supplies: [{ id: 'i1', unit_cost: '1000', facility: 'f-1' }],
    tools: [],
    batches: [
      {
        id: 'b1',
        batch_code: 'L-1',
        quantity: '100',
        cost: '50000',
        facility: 'f-1',
        supplies_used: [{ supply_id: 'i1', quantity: 20 }],
      },
    ],
    vaccines: [],
    purchases: [
      { id: 'pu1', date: '2026-11-01', status: 'recibida', total_amount: '20000', facility: 'f-1' },
      { id: 'pu2', date: '2026-11-01', status: 'cancelada', total_amount: '9', facility: 'f-1' },
    ],
    losses: [],
    sales: [
      {
        id: 's1',
        date: '2026-11-03',
        product: 'Leche',
        batch: 'b1',
        quantity: '40',
        unit_price: '3000',
        total: '120000',
        facility: 'f-1',
      },
    ],
    expenses: [
      {
        id: 'e1',
        date: '2026-11-04',
        category: 'jornal',
        description: 'Jornal de ordeño',
        amount: '30000',
        batch: 'b1',
        facility: 'f-1',
      },
      {
        id: 'e2',
        date: '2026-11-05',
        category: 'veterinario',
        description: 'Visita',
        amount: '80000',
        batch: null,
        facility: 'f-1',
      },
    ],
    payments: [
      {
        id: 'p1',
        direction: 'cobro',
        sale: 's1',
        date: '2026-11-06',
        amount: '30000',
        facility: 'f-1',
      },
    ],
  }
}

describe('the records behind a figure, offline', () => {
  const detail = (figure: Parameters<typeof localFigureDetail>[1]) =>
    localFigureDetail(snapshot(), figure, '2026-11-01', '2026-11-30', 'f-1')

  it('brings the units sold at their batch unit cost, with the linked wage in it', () => {
    // (20 x 1000 + 50000 + 30000) / 100 = 1000 per unit; 40 sold.
    expect(detail('costo_ventas')).toMatchObject({ total: 40000, count: 1 })
  })

  it('lists the expenses not linked to a batch, and what is still owed', () => {
    expect(detail('otros_gastos').results.map((r) => r.id)).toEqual(['e2'])
    expect(detail('personal').count).toBe(0)
    expect(detail('por_cobrar')).toMatchObject({ total: 90000 })
    // Both expenses and the received purchase are owed; the cancelled one is not.
    expect(detail('por_pagar')).toMatchObject({ total: 130000, count: 3 })
  })

  it('names the record a collection settles, so the row can open it', () => {
    const [row] = detail('cobros').results
    expect(row).toMatchObject({ model: 'payment', parent_model: 'sale', parent_id: 's1' })
  })
})

describe('money records offline', () => {
  it('a sale waits in the outbox with the total the server will derive', async () => {
    const { result } = renderHook(() => useSales())
    await act(async () => {
      await result.current.create({
        date: '2026-11-03',
        customer: '',
        facility: null,
        batch: null,
        product: 'Queso',
        quantity: 4,
        unit: 'kg',
        unitPrice: 25000,
        notes: '',
      })
    })
    const [entry] = await fake.outbox.toArray()
    expect(entry).toMatchObject({ model: 'sales', operation: 'create' })
    expect(entry.payload).toMatchObject({ facility: 'f-1', total: '100000', quantity: '4' })
    await waitFor(() =>
      expect(result.current.sales[0]).toMatchObject({ total: 100000, pending: true }),
    )
  })

  it('a payment takes its direction and facility locally until it syncs', async () => {
    const { result } = renderHook(() => usePayments())
    await act(async () => {
      await result.current.create(
        {
          target: 'sale',
          targetId: 's1',
          date: '2026-11-04',
          amount: 1000,
          method: 'efectivo',
          notes: '',
        },
        'f-1',
      )
    })
    const [entry] = await fake.outbox.toArray()
    expect(entry.payload).toMatchObject({ direction: 'cobro', facility: 'f-1', sale: 's1' })
  })
})
