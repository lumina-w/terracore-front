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
import { SalesTab } from '@/features/finance/SalesTab'

const fake = db as unknown as FakeDb
const tab = { creating: false, onCreatingChange: () => {} }

beforeEach(() => {
  resetFakeDb(fake)
})

describe('SalesTab y SalesCharts', () => {
  it('muestra KPIs y gráficos filtrados por Este mes por defecto y actualiza títulos y datos al cambiar el período', async () => {
    const base = { facility: 'f1', version: 1, deleted_at: null }
    await fake.sales.add({
      ...base,
      id: 'sale-nov',
      date: '2026-11-10',
      customer: 'Cliente Hoy',
      batch: null,
      product: 'Leche',
      quantity: '10',
      unit: 'L',
      unit_price: '3000',
      total: '30000',
      notes: '',
    })
    await fake.sales.add({
      ...base,
      id: 'sale-sep',
      date: '2026-09-05',
      customer: 'Cliente Pasado',
      batch: null,
      product: 'Queso',
      quantity: '2',
      unit: 'kg',
      unit_price: '20000',
      total: '40000',
      notes: '',
    })
    await fake.payments.add({
      ...base,
      id: 'pay-sep',
      direction: 'cobro',
      sale: 'sale-sep',
      expense: null,
      purchase: null,
      date: '2026-09-12',
      amount: '40000',
      method: 'efectivo',
      notes: '',
    })

    const { fireEvent } = await import('@testing-library/react')
    render(<SalesTab {...tab} />)

    // Por defecto ("Este mes", noviembre 2026): KPIs, gráficos y tabla dicen "de este mes" y muestran solo Leche ($30.000).
    expect(
      await screen.findByText(/1 venta\(s\) en este mes · \$ 30\.000 vendidos/),
    ).toBeInTheDocument()
    expect(screen.getByText('Ventas de este mes')).toBeInTheDocument()
    expect(screen.getByText('Total vendido de este mes')).toBeInTheDocument()
    expect(screen.getByText('Cobrado de este mes')).toBeInTheDocument()
    expect(screen.getByText('Por cobrar de este mes')).toBeInTheDocument()
    expect(screen.getByText('Ventas y cobros de este mes')).toBeInTheDocument()
    expect(screen.getByText('Ventas por producto de este mes')).toBeInTheDocument()
    expect(screen.getAllByText('Leche').length).toBeGreaterThanOrEqual(2)
    expect(screen.queryByText('Queso')).toBeNull()

    // Al cambiar a "Personalizado", los títulos conservan "del período (DD/MM/YYYY - DD/MM/YYYY)".
    fireEvent.click(screen.getByRole('button', { name: 'Período de ventas' }))
    fireEvent.click(await screen.findByText('Personalizado'))

    expect(
      await screen.findByText('Total vendido del período (01/11/2026 - 16/11/2026)'),
    ).toBeInTheDocument()
    expect(screen.getByText('Ventas del período (01/11/2026 - 16/11/2026)')).toBeInTheDocument()
    expect(
      screen.getByText('Ventas y cobros del período (01/11/2026 - 16/11/2026)'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Ventas por producto del período (01/11/2026 - 16/11/2026)'),
    ).toBeInTheDocument()

    // Al cambiar a "Todo", incluye también Queso de septiembre ($70.000).
    fireEvent.click(screen.getByRole('button', { name: 'Período de ventas' }))
    fireEvent.click(await screen.findByText('Todo'))

    expect(await screen.findByText('Ventas y cobros en total')).toBeInTheDocument()
    expect(screen.getByText('Ventas en total')).toBeInTheDocument()
    expect(screen.getByText(/2 venta\(s\) en total · \$ 70\.000 vendidos/)).toBeInTheDocument()
    expect(screen.getByText('Ventas por producto en total')).toBeInTheDocument()
    expect(screen.getAllByText('Queso').length).toBeGreaterThanOrEqual(2)
    expect(screen.getAllByText('$ 70.000').length).toBeGreaterThanOrEqual(1)
  })
})
