import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
vi.mock('dexie-react-hooks', async () => (await import('@/test/liveQuery')).liveQueryModule())
const online = vi.hoisted(() => ({ value: true }))
vi.mock('@/hooks/useOnlineStatus', () => ({ useOnlineStatus: () => online.value }))
// The header: which facility is picked, and whether there is a picker at all.
const header = vi.hoisted(() => ({
  facilityId: null as string | null,
  choice: true,
  facilities: [
    { id: 'f-1', name: 'Finca Norte', type: 'farm', address: '', is_active: true, created_at: '' },
    { id: 'f-2', name: 'Finca Sur', type: 'pen', address: '', is_active: true, created_at: '' },
  ],
}))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({
    facilityId: header.facilityId,
    activeFacility: header.facilities.find((f) => f.id === header.facilityId) ?? null,
    facilities: header.facilities,
  }),
  useFacilityChoice: () => header.choice,
}))
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  fetchAllPages: vi.fn(),
  getStoredToken: () => localStorage.getItem('tc_access'),
}))
vi.mock('@/components/layout/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
import { db } from '@/lib/db'
import { fetchWithAuth } from '@/services/auth'
import { FinancePage } from '@/features/finance/FinancePage'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'
const fake = db as unknown as FakeDb
const SUMMARY = {
  mes: 'noviembre 2026',
  period_start: '2026-11-01',
  period_end: '2026-11-30',
  plan_level: 'profesional',
  ingresos_mes: 0,
  ingresos_detalle: {},
  gastos_salud_mes: 0,
  utilidad_estimada: 0,
  valor_inventario: 0,
  valor_herramientas: 0,
  herramientas_aplica: true,
  valor_hato: 0,
  patrimonio_estimado: 0,
}
beforeEach(() => {
  resetFakeDb(fake)
  localStorage.setItem('tc_access', 'x')
  vi.mocked(fetchWithAuth).mockImplementation(async (url) => {
    const u = String(url)
    const body = u.includes('/finance/summary/') ? SUMMARY : { results: [], next: null }
    return {
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => body,
      text: async () => JSON.stringify(body),
    } as Response
  })
})
afterEach(() => localStorage.clear())
describe('Finanzas tabs', () => {
  it('opens Rentabilidad with its summary cards', async () => {
    render(
      <MemoryRouter>
        <FinancePage />
      </MemoryRouter>,
    )
    await userEvent.click(await screen.findByRole('tab', { name: /Rentabilidad/ }))
    expect(await screen.findByText(/Ingresos de lotes/)).toBeInTheDocument()
    expect(screen.getByText('Lotes con sobrecosto')).toBeInTheDocument()
    expect(screen.getByRole('searchbox', { name: 'Buscar lotes' })).toBeInTheDocument()
  })

  for (const tab of ['Personal', 'Proveedores', 'Rentabilidad']) {
    it(`opens ${tab} without the error screen`, async () => {
      const base = { facility: 'f-1', version: 1, deleted_at: null }
      await fake.workers.add({
        ...base,
        id: 'w-1',
        name: 'Ana',
        document: '',
        phone: '',
        user: 'u-1',
        pay_type: 'jornal',
        rate: '50000',
        is_active: true,
        notes: '',
      })
      await fake.suppliers.add({
        ...base,
        id: 's-1',
        name: 'Agro SA',
        nit: '',
        phone: '',
        email: '',
        address: '',
        notes: '',
      })
      // A purchase still owed: the Proveedores card lists it in its hover breakdown.
      await fake.purchases.add({
        ...base,
        id: 'p-1',
        supplier: 's-1',
        supplier_name: 'Agro SA',
        date: '2026-11-01',
        invoice_number: '',
        status: 'recibida',
        notes: '',
        total_amount: '10000',
        items: [
          { supply: null, description: 'Sal', quantity: '2', unit_cost: '5000', subtotal: '10000' },
        ],
      })
      render(
        <MemoryRouter>
          <FinancePage />
        </MemoryRouter>,
      )
      await userEvent.click(await screen.findByRole('tab', { name: new RegExp(tab) }))
      await new Promise((r) => setTimeout(r, 300))
      expect(screen.queryByText('Algo salió mal')).toBeNull()
      expect(screen.getByRole('tab', { name: new RegExp(tab), selected: true })).toBeInTheDocument()
    })
  }
})
