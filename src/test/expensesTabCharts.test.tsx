import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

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
vi.mock('@/features/finance/format', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/finance/format')>()
  return { ...actual, todayISO: () => '2026-11-16' }
})
vi.mock('@/lib/dates', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/dates')>()
  return { ...actual, todayInBogota: () => '2026-11-16' }
})

import { db } from '@/lib/db'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'
import { ExpensesTab } from '@/features/finance/ExpensesTab'

const fake = db as unknown as FakeDb
const tab = { creating: false, onCreatingChange: () => {} }

beforeEach(() => {
  resetFakeDb(fake)
})

describe('ExpensesTab y ExpensesCharts', () => {
  it('muestra KPIs y gráficos filtrados por Este mes por defecto y actualiza títulos y datos al cambiar el período', async () => {
    const base = { facility: 'f1', version: 1, deleted_at: null }
    await fake.expenses.add({
      ...base,
      id: 'exp-nov',
      date: '2026-11-10',
      category: 'transporte',
      description: 'Flete leche',
      amount: '25000',
      worker: null,
      supplier: null,
      batch: null,
      health_events: [],
      period_start: null,
      period_end: null,
      notes: '',
    })
    await fake.expenses.add({
      ...base,
      id: 'exp-sep',
      date: '2026-09-05',
      category: 'veterinario',
      description: 'Consulta',
      amount: '50000',
      worker: null,
      supplier: null,
      batch: null,
      health_events: [],
      period_start: null,
      period_end: null,
      notes: '',
    })
    await fake.payments.add({
      ...base,
      id: 'pay-sep',
      direction: 'pago',
      sale: null,
      expense: 'exp-sep',
      purchase: null,
      date: '2026-09-12',
      amount: '50000',
      method: 'efectivo',
      notes: '',
    })

    const { fireEvent } = await import('@testing-library/react')
    render(<ExpensesTab {...tab} />)

    // Por defecto ("Este mes", noviembre 2026): KPIs, gráficos y tabla dicen "de este mes" y muestran solo Transporte ($25.000).
    expect(await screen.findByText(/1 gasto\(s\) en este mes · \$ 25\.000/)).toBeInTheDocument()
    expect(screen.getByText('Gastos registrados de este mes')).toBeInTheDocument()
    expect(screen.getByText('Total gastado de este mes')).toBeInTheDocument()
    expect(screen.getByText('Pagado de este mes')).toBeInTheDocument()
    expect(screen.getByText('Por pagar de este mes')).toBeInTheDocument()
    expect(screen.getByText('Gastos y pagos de este mes')).toBeInTheDocument()
    expect(screen.getByText('Gastos por categoría de este mes')).toBeInTheDocument()
    expect(screen.getAllByText('Transporte').length).toBeGreaterThanOrEqual(2)
    expect(screen.queryByText('Servicio veterinario')).toBeNull()

    // Al cambiar a "Personalizado", los títulos conservan "del período (DD/MM/YYYY - DD/MM/YYYY)".
    fireEvent.click(screen.getByRole('button', { name: 'Período de gastos' }))
    fireEvent.click(await screen.findByText('Personalizado'))

    expect(
      await screen.findByText('Total gastado del período (01/11/2026 - 16/11/2026)'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Gastos registrados del período (01/11/2026 - 16/11/2026)'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Gastos y pagos del período (01/11/2026 - 16/11/2026)'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Gastos por categoría del período (01/11/2026 - 16/11/2026)'),
    ).toBeInTheDocument()

    // Al cambiar a "Todo", incluye también Servicio veterinario de septiembre ($75.000).
    fireEvent.click(screen.getByRole('button', { name: 'Período de gastos' }))
    fireEvent.click(await screen.findByText('Todo'))

    expect(await screen.findByText('Gastos y pagos en total')).toBeInTheDocument()
    expect(screen.getByText('Gastos registrados en total')).toBeInTheDocument()
    expect(screen.getByText(/2 gasto\(s\) en total · \$ 75\.000/)).toBeInTheDocument()
    expect(screen.getByText('Gastos por categoría en total')).toBeInTheDocument()
    expect(screen.getAllByText('Servicio veterinario').length).toBeGreaterThanOrEqual(2)
    expect(screen.getAllByText('$ 75.000').length).toBeGreaterThanOrEqual(1)
  })
})
