import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
vi.mock('dexie-react-hooks', async () => (await import('@/test/liveQuery')).liveQueryModule())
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
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'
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

// The rows are dated 2026-11-01 and the tabs open on the current month: pin "today" inside it.
afterEach(() => {
  vi.useRealTimers()
})

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-20T12:00:00'))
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
      expect.arrayContaining([
        'Periodo',
        'Proveedor',
        'Lote de producción',
        'Eventos de salud',
        'Sede',
      ]),
    )
    expect(screen.getAllByText('Solla').length).toBeGreaterThan(0)
  })

  it('Semilla no muestra proveedores dentro de gastos registrados', async () => {
    render(<ExpensesTab {...tab} planLevel="semilla" />)
    await screen.findByText('Cerca')
    expect(heads()).not.toContain('Proveedor')
    expect(screen.queryByText('Solla')).toBeNull()
  })

  it('Compras has the lines, Sede and Notas', async () => {
    render(<PurchasesTab {...tab} />)
    await screen.findByText('Pedido mensual')
    expect(heads()).toEqual(expect.arrayContaining(['Detalle', 'Sede', 'Notas de la compra']))
  })

  it('Proveedores has Dirección and Notas', async () => {
    render(<SuppliersTab {...tab} />)
    await screen.findByText('Calle 1')
    expect(heads()).toEqual(expect.arrayContaining(['Dirección', 'Notas del proveedor']))
  })

  it('Personal shows phone, agreed pay, Sede and Notas on the worker card, and the log its links', async () => {
    render(<PersonnelTab {...tab} />)
    // Workers render as cards (no table), so their fields are read from the card itself.
    const card = (await screen.findByText('Turno día')).closest('li') as HTMLElement
    const inCard = within(card)
    expect(inCard.getByText('300')).toBeInTheDocument()
    expect(inCard.getByText(/Jornal · \$\s?50\.000/)).toBeInTheDocument()
    expect(inCard.getByText('Sede')).toBeInTheDocument()
    expect(inCard.getByText('Notas')).toBeInTheDocument()
    expect(heads()).toEqual(
      expect.arrayContaining([
        'Trabajador',
        'Lote',
        'Evento de salud',
        'Sede',
        'Notas del registro',
      ]),
    )
  })

  it('Pérdidas has Descripción and Sede', async () => {
    render(<LossesTab {...tab} />)
    await screen.findByText('Faltó un bulto')
    expect(heads()).toEqual(expect.arrayContaining(['Descripción', 'Sede']))
  })

  it('every row has one cell per header, so Fecha de creación lines up', async () => {
    const cases: [() => React.ReactElement, string][] = [
      [() => <SalesTab {...tab} />, 'Leche'],
      [() => <ExpensesTab {...tab} />, 'Cerca'],
      [() => <PurchasesTab {...tab} />, 'Pedido mensual'],
      [() => <SuppliersTab {...tab} />, 'Calle 1'],
      [() => <LossesTab {...tab} />, 'Faltó un bulto'],
    ]
    for (const [view, text] of cases) {
      const { unmount, container } = render(view())
      await screen.findAllByText(text)
      const headCount = container.querySelectorAll('thead th').length
      expect(heads()).toContain('Fecha de creación')
      for (const row of container.querySelectorAll('tbody tr')) {
        expect(row.querySelectorAll('td').length).toBe(headCount)
      }
      unmount()
    }
  })

  it('Compras opens with the same KPI row as Ventas', async () => {
    render(<PurchasesTab {...tab} />)
    await screen.findByText('Pedido mensual')
    expect(screen.getByText(/Total comprado/)).toBeInTheDocument()
    expect(screen.getByText(/^Por pagar /)).toBeInTheDocument()
  })
})
