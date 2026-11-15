import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('@/lib/db', async () => (await import('./fakeDexie')).fakeDbModule())
vi.mock('dexie-react-hooks', async () => (await import('./liveQuery')).liveQueryModule())
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(async () => new Response('[]', { status: 200 })),
  getStoredToken: () => null,
}))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({
    facilityId: null,
    facilities: [{ id: 'f1', name: 'Finca Norte', is_active: true }],
  }),
  useFacilityChoice: () => false,
}))

import { db } from '@/lib/db'
import { resetFakeDb, type FakeDb } from './fakeDexie'
import { SalesTab } from '@/features/finance/SalesTab'
import { ExpensesTab } from '@/features/finance/ExpensesTab'
import { PurchasesTab } from '@/features/finance/PurchasesTab'
import { SuppliersTab } from '@/features/finance/SuppliersTab'
import { PersonnelTab } from '@/features/finance/PersonnelTab'
import { LossesTab } from '@/features/finance/LossesTab'

const fake = db as unknown as FakeDb
const tab = { creating: false, onCreatingChange: () => {} }
const heads = () =>
  screen.getAllByRole('columnheader').map((h) => (h.textContent ?? '').replace(/[▲▼]/g, '').trim())

beforeEach(async () => {
  resetFakeDb(fake)
  const base = { facility: 'f1', version: 1, deleted_at: null }
  await fake.suppliers.add({
    id: 's1',
    name: 'Solla',
    nit: '900123456-7',
    contact_name: 'Ana',
    phone: '3001234567',
    email: 'a@b.co',
    address: 'Calle 1',
    notes: 'Entrega los lunes',
    is_active: true,
    version: 1,
    deleted_at: null,
  })
  await fake.workers.add({
    ...base,
    id: 'w1',
    name: 'Luis',
    document: '123',
    phone: '300',
    pay_type: 'jornal',
    rate: '50000',
    is_active: true,
    notes: 'Turno día',
    user: null,
  })
  await fake.work_logs.add({
    ...base,
    id: 'l1',
    worker: 'w1',
    date: '2026-11-01',
    hours: '8',
    activity: 'Ordeño',
    batch: null,
    health_event: null,
    notes: '',
  })
  await fake.sales.add({
    ...base,
    id: 'v1',
    date: '2026-11-01',
    customer: 'Ana',
    product: 'Leche',
    quantity: '10',
    unit: 'L',
    unit_price: '2000',
    total: '20000',
    batch: null,
    notes: '',
  })
  await fake.expenses.add({
    ...base,
    id: 'e1',
    category: 'otros',
    description: 'Cerca',
    date: '2026-11-01',
    period_start: '2026-10-01',
    period_end: '2026-10-31',
    amount: '1000',
    worker: null,
    supplier: 's1',
    batch: null,
    health_events: [],
    notes: '',
  })
  await fake.purchases.add({
    ...base,
    id: 'p1',
    supplier: 's1',
    supplier_name: 'Solla',
    date: '2026-11-01',
    invoice_number: 'F-1',
    status: 'recibida',
    notes: 'Pedido mensual',
    total_amount: '10000',
    items: [
      { supply: null, description: 'Sal', quantity: '2', unit_cost: '5000', subtotal: '10000' },
    ],
  })
  await fake.losses.add({
    ...base,
    id: 'x1',
    cause: 'robo',
    description: 'Faltó un bulto',
    estimated_value: '5000',
    occurred_at: '2026-11-01',
    animal: null,
    batch: null,
    supply: null,
    quantity: null,
    recorded_by_name: 'Ana',
  })
})

describe('Finanzas tables show every field the backend takes', () => {
  it('Ventas has Sede', async () => {
    render(<SalesTab {...tab} />)
    await screen.findByRole('cell', { name: 'Leche' })
    expect(heads()).toContain('Sede')
  })

  it('Gastos has Periodo, Proveedor, Lote, Eventos de salud and Sede', async () => {
    render(<ExpensesTab {...tab} />)
    await screen.findByText('Cerca')
    expect(heads()).toEqual(
      expect.arrayContaining(['Periodo', 'Proveedor', 'Lote', 'Eventos de salud', 'Sede']),
    )
    expect(screen.getAllByText('Solla').length).toBeGreaterThan(0)
  })

  it('Compras has the lines, Sede and Notas', async () => {
    render(<PurchasesTab {...tab} />)
    await screen.findByText('Pedido mensual')
    expect(heads()).toEqual(expect.arrayContaining(['Detalle', 'Sede', 'Notas']))
  })

  it('Proveedores has Dirección and Notas', async () => {
    render(<SuppliersTab {...tab} />)
    await screen.findByText('Calle 1')
    expect(heads()).toEqual(expect.arrayContaining(['Dirección', 'Notas']))
  })

  it('Personal has document, phone, agreed pay, Sede and Notas, and the log its links', async () => {
    render(<PersonnelTab {...tab} />)
    await screen.findByText('Turno día')
    expect(heads()).toEqual(
      expect.arrayContaining([
        'Documento',
        'Teléfono',
        'Pago acordado',
        'Sede',
        'Lote',
        'Evento de salud',
      ]),
    )
  })

  it('Pérdidas has Descripción and Sede', async () => {
    render(<LossesTab {...tab} />)
    await screen.findByText('Faltó un bulto')
    expect(heads()).toEqual(expect.arrayContaining(['Descripción', 'Sede']))
  })
})
