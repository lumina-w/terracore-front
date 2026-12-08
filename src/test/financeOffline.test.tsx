import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
vi.mock('dexie-react-hooks', async () => (await import('@/test/liveQuery')).liveQueryModule())
const online = vi.hoisted(() => ({ value: false }))
vi.mock('@/hooks/useOnlineStatus', () => ({ useOnlineStatus: () => online.value }))
const facility = vi.hoisted(() => ({ id: null as string | null }))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({ facilityId: facility.id }),
}))
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  getStoredToken: () => localStorage.getItem('tc_access'),
}))

import { db } from '@/lib/db'
import { fetchWithAuth } from '@/services/auth'
import { OfflineError } from '@/lib/apiCache'
import { writeStatusCache } from '@/lib/statusCache'
import {
  useFinanceStatements,
  useFinanceSummary,
  useLoteCosts,
  useLosses,
  usePurchases,
  useSuppliers,
} from '@/hooks/useFinance'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb
const month = () => new Date().toISOString().slice(0, 7)

function signIn(plan: string) {
  localStorage.setItem('tc_access', `h.${btoa(JSON.stringify({ user_id: 'u', tenant_id: 't' }))}.s`)
  writeStatusCache({ plan })
}

beforeEach(() => {
  resetFakeDb(fake)
  localStorage.clear()
  online.value = false
  facility.id = null
  vi.mocked(fetchWithAuth).mockReset()
  vi.mocked(fetchWithAuth).mockRejectedValue(new OfflineError())
})
afterEach(() => localStorage.clear())

describe('suppliers offline', () => {
  const DRAFT = {
    name: ' Agro SA ',
    nit: '900',
    contactName: '',
    phone: '',
    email: '',
    address: '',
    notes: '',
    isActive: true,
  }

  it('creates, edits and deletes through the outbox, and shows them pending', async () => {
    const { result } = renderHook(() => useSuppliers())

    await act(async () => {
      await result.current.create(DRAFT)
    })
    let [entry] = await fake.outbox.toArray()
    expect(entry).toMatchObject({ model: 'suppliers', operation: 'create' })
    expect(entry.payload).toMatchObject({ name: 'Agro SA', nit: '900', is_active: true })
    await waitFor(() =>
      expect(result.current.suppliers[0]).toMatchObject({ name: 'Agro SA', pending: true }),
    )

    const id = result.current.suppliers[0].id
    await act(async () => {
      await result.current.update(id, { ...DRAFT, name: 'Agro SAS' })
    })
    // still its creation, with the new name
    ;[entry] = await fake.outbox.toArray()
    expect(entry).toMatchObject({ operation: 'create' })
    expect((entry.payload as Record<string, unknown>).name).toBe('Agro SAS')

    await act(async () => {
      await result.current.remove(id)
    })
    expect(await fake.outbox.count()).toBe(0)
    await waitFor(() => expect(result.current.suppliers).toHaveLength(0))
    expect(fetchWithAuth).not.toHaveBeenCalled()
  })
})

describe('purchases offline', () => {
  const DRAFT = {
    supplier: 's-1',
    facility: null,
    date: '2026-09-01',
    invoiceNumber: 'F-1',
    status: 'pendiente' as const,
    notes: '',
    items: [
      { supply: null, description: 'Sal', quantity: 2, unitCost: 5, subtotal: 0 },
      { supply: 's-9', description: 'Maíz', quantity: 1, unitCost: 30, subtotal: 0 },
    ],
  }

  it('saves the purchase with an id on each line and the total the server will derive', async () => {
    await fake.suppliers.put({ id: 's-1', name: 'Agro SA', deleted_at: null })
    facility.id = 'f-1'
    const { result } = renderHook(() => usePurchases())

    await act(async () => {
      await result.current.create(DRAFT)
    })

    const [entry] = await fake.outbox.toArray()
    expect(entry).toMatchObject({ model: 'purchases', operation: 'create' })
    const items = (entry.payload as Record<string, unknown>).items as {
      id: string
      quantity: string
      unit_cost: string
    }[]
    expect(items).toHaveLength(2)
    expect(items.every((i) => /^[0-9a-f-]{36}$/.test(i.id))).toBe(true)
    expect(items[0]).toMatchObject({ quantity: '2', unit_cost: '5' })
    expect(entry.payload).toMatchObject({ facility: 'f-1', total_amount: '40' })
    await waitFor(() =>
      expect(result.current.purchases[0]).toMatchObject({
        supplierName: 'Agro SA',
        totalAmount: 40,
        pending: true,
      }),
    )
  })

  it('an edit sends the whole purchase (the lines replace the old ones)', async () => {
    await fake.purchases.put({
      id: 'p-1',
      supplier: 's-1',
      facility: null,
      date: '2026-09-01',
      invoice_number: '',
      status: 'pendiente',
      total_amount: '10.00',
      notes: '',
      items: [{ id: 'i-1', quantity: '1', unit_cost: '10' }],
      version: 2,
      deleted_at: null,
      _dirty: false,
    })
    const { result } = renderHook(() => usePurchases())
    await waitFor(() => expect(result.current.purchases).toHaveLength(1))

    await act(async () => {
      await result.current.update('p-1', { ...DRAFT, items: [DRAFT.items[0]] })
    })

    const [entry] = await fake.outbox.toArray()
    expect(entry).toMatchObject({ operation: 'update', record_id: 'p-1' })
    expect(entry.payload).toMatchObject({ version: 2, total_amount: '10' })
    expect(((entry.payload as Record<string, unknown>).items as unknown[]).length).toBe(1)
    await waitFor(() => expect(result.current.purchases[0].totalAmount).toBe(10))
  })
})

describe('losses offline', () => {
  it('creates and edits a loss, stamped with the facility on screen', async () => {
    facility.id = 'f-1'
    const draft = {
      cause: 'robo' as const,
      facility: null,
      description: 'Dos gallinas',
      notes: '',
      estimatedValue: 80,
      occurredAt: '2026-09-01',
      animal: null,
      batch: null,
      supply: null,
      quantity: null,
    }
    const { result } = renderHook(() => useLosses())

    await act(async () => {
      await result.current.create(draft)
    })

    const [entry] = await fake.outbox.toArray()
    expect(entry).toMatchObject({ model: 'losses', operation: 'create' })
    expect(entry.payload).toMatchObject({ facility: 'f-1', estimated_value: '80', cause: 'robo' })
    await waitFor(() =>
      expect(result.current.losses[0]).toMatchObject({ estimatedValue: 80, pending: true }),
    )
  })
})

describe('the figures offline are recomputed from Dexie as it changes', () => {
  it('the summary counts a purchase as owed the moment it is saved on this device', async () => {
    signIn('profesional')
    const { result } = renderHook(() => useFinanceSummary())
    await waitFor(() => expect(result.current.summary?.plan_level).toBe('profesional'))
    expect(result.current.source).toBe('local')
    expect(result.current.summary?.saldos?.por_pagar).toBe(0)

    await act(async () => {
      await fake.purchases.put({
        id: 'p-1',
        supplier: 's',
        facility: null,
        date: `${month()}-01`,
        status: 'recibida',
        total_amount: '250.00',
        items: [],
        deleted_at: null,
      })
    })

    // Buying is not an expense: it is owed until it is paid.
    await waitFor(() => expect(result.current.summary?.saldos?.por_pagar).toBe(250))
    expect(result.current.summary?.gastos?.insumos).toBe(0)
    expect(result.current.summary?.utilidad_estimada).toBe(0)
  })

  it('the summary respects the plan: no tools on Semilla', async () => {
    signIn('semilla')
    await fake.tools.put({ id: 't', purchase_cost: '500', facility: null, deleted_at: null })
    const { result } = renderHook(() => useFinanceSummary())

    await waitFor(() => expect(result.current.summary).not.toBeNull())
    expect(result.current.summary?.valor_herramientas).toBe(0)
    expect(result.current.summary?.herramientas_aplica).toBe(false)
    // Semilla has the five categories now, but no Herramientas line.
    expect(result.current.summary?.gastos?.herramientas).toBeUndefined()
    expect(result.current.summary?.gastos?.total).toBe(0)
  })

  it('the summary follows the facility on screen', async () => {
    signIn('semilla')
    await fake.animals.put({ id: 'a1', purchase_price: '100', facility: 'f-1', deleted_at: null })
    await fake.animals.put({ id: 'a2', purchase_price: '900', facility: 'f-2', deleted_at: null })
    facility.id = 'f-1'
    const { result } = renderHook(() => useFinanceSummary())

    await waitFor(() => expect(result.current.summary?.valor_hato).toBe(100))
  })

  it('the profitability lists the batches of this device, ranked', async () => {
    signIn('profesional')
    await fake.production_batches.put({
      id: 'b-1',
      batch_code: 'L-1',
      date: '2026-09-01',
      product_type: 'leche',
      quantity: '10',
      sale_price: '3',
      facility: null,
      supplies_used: [],
      deleted_at: null,
    })
    const { result } = renderHook(() => useLoteCosts())

    await waitFor(() => expect(result.current.loteCosts.map((c) => c.batchCode)).toEqual(['L-1']))
    expect(result.current.source).toBe('local')
    expect(result.current.loteCosts[0]).toMatchObject({ revenue: 30, marginPct: 100 })
  })

  it('the history shows this month computed here', async () => {
    signIn('semilla')
    const { result } = renderHook(() => useFinanceStatements())

    await waitFor(() => expect(result.current.statements.length).toBeGreaterThan(0))
    expect(result.current.source).toBe('local')
    expect(result.current.statements[0].periodType).toBe('mensual')
  })
})
