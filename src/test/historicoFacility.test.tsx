import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, renderHook, screen, waitFor } from '@testing-library/react'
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
import { OfflineError, offlineFallback } from '@/lib/apiCache'
import { ApiError } from '@/lib/apiError'
import { todayInBogota } from '@/lib/dates'
import { writeStatusCache } from '@/lib/statusCache'
import { facilityStatementsUrl, resetWarmCache, warmApiCache } from '@/lib/warmCache'
import { withFacility } from '@/features/facilities/facilitiesService'
import { FinancePage } from '@/features/finance/FinancePage'
import { StatementsTab } from '@/features/finance/StatementsTab'
import { loadRangeStatement, loadStatements } from '@/features/finance/localFinance'
import { useFinanceStatements, useRangeStatement } from '@/hooks/useFinance'
import type { BackendStatement } from '@/features/finance/types'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb

const STATEMENTS = '/api/v1/finance/statements/'
const RANGE = '/api/v1/finance/statements/range/'

/** What a backend from before the per-facility history answers to `?facility=`. */
const LEGACY_REFUSAL = {
  detail:
    'El histórico de statements es consolidado. Para el P&L de una sede usa /finance/summary/?facility=.',
}
const CONSOLIDATED_DENIED = {
  detail:
    'El histórico consolidado es de toda la empresa y tu usuario está limitado a ciertas sedes. Usa ?facility= con una de tus sedes para ver su histórico.',
}
const FACILITY_DENIED = {
  detail: 'No tienes acceso al histórico de esta sede. Usa ?facility= con una de tus sedes.',
}

function statement(over: Partial<BackendStatement> = {}): BackendStatement {
  return {
    id: 'st-1',
    facility: null,
    period_start: '2026-11-01',
    period_end: '2026-11-30',
    period_type: 'mensual',
    plan_level: 'semilla',
    revenue_total: '0.00',
    revenue_by_product: {},
    health_expenses: '0.00',
    expenses_total: '0.00',
    net_profit: '0.00',
    inventory_value: '0.00',
    livestock_value: '0.00',
    estimated_equity: '0.00',
    is_closed: false,
    generated_at: '2026-11-12T10:00:00Z',
    ...over,
  }
}

const ALL_ROW = statement({ id: 'st-all', revenue_total: '9000.00' })
const F1_ROW = statement({ id: 'st-f1', facility: 'f-1', revenue_total: '1234.00' })
const F2_ROW = statement({ id: 'st-f2', facility: 'f-2', revenue_total: '5678.00' })
const RANGE_F1 = statement({
  id: 'range-f1',
  facility: 'f-1',
  period_type: 'personalizado',
  revenue_total: '4321.00',
  generated_at: null,
  equity_as_of: 'today',
})

const SUMMARY = {
  mes: 'noviembre 2026',
  period_start: '2026-11-01',
  period_end: '2026-11-30',
  plan_level: 'semilla',
  ingresos_mes: 0,
  ingresos_detalle: {},
  gastos_salud_mes: 0,
  utilidad_estimada: 0,
  valor_inventario: 0,
  valor_herramientas: 0,
  herramientas_aplica: false,
  valor_hato: 0,
  patrimonio_estimado: 0,
}

type Reply = { status?: number; body: unknown }

/** Answers each request by its url; anything not routed is a 404. */
function serve(route: (url: string) => Reply | undefined) {
  vi.mocked(fetchWithAuth).mockImplementation(async (url) => {
    const reply = route(String(url)) ?? { status: 404, body: { detail: 'No encontrado.' } }
    const status = reply.status ?? 200
    return {
      ok: status < 400,
      status,
      headers: new Headers(),
      json: async () => reply.body,
    } as Response
  })
}

const asked = () => vi.mocked(fetchWithAuth).mock.calls.map((c) => String(c[0]))
const list = (rows: BackendStatement[]): Reply => ({ body: { results: rows, next: null } })

/** A backend with the history per facility: each scope has its own list and range. */
function currentBackend(url: string): Reply | undefined {
  if (url.startsWith('/api/v1/finance/summary/')) return { body: SUMMARY }
  if (url === STATEMENTS) return list([ALL_ROW])
  if (url === `${STATEMENTS}?facility=f-1`) return list([F1_ROW])
  if (url === `${STATEMENTS}?facility=f-2`) return list([F2_ROW])
  if (url.startsWith(RANGE) && url.endsWith('&facility=f-1')) return { body: RANGE_F1 }
  if (url.startsWith(RANGE)) return { body: { ...RANGE_F1, id: 'range-all', facility: null } }
  return undefined
}

/** The same backend as a user limited to f-1 sees it. */
function asRestrictedToF1(url: string): Reply | undefined {
  if (url.startsWith('/api/v1/finance/summary/')) return { body: SUMMARY }
  if (url === `${STATEMENTS}?facility=f-1`) return list([F1_ROW])
  if (url.startsWith(RANGE) && url.endsWith('&facility=f-1')) return { body: RANGE_F1 }
  if (url.includes('facility=')) return { status: 403, body: FACILITY_DENIED }
  if (url.startsWith(STATEMENTS)) return { status: 403, body: CONSOLIDATED_DENIED }
  return undefined
}

/** A backend from before the per-facility history: `?facility=` is a 400. */
function legacyBackend(url: string): Reply | undefined {
  if (url.startsWith('/api/v1/finance/summary/')) return { body: SUMMARY }
  if (url.startsWith(STATEMENTS) && url.includes('facility=')) {
    return { status: 400, body: LEGACY_REFUSAL }
  }
  if (url === STATEMENTS) return list([ALL_ROW])
  if (url.startsWith(RANGE)) return { body: { ...RANGE_F1, id: 'range-all', facility: null } }
  return undefined
}

const income = () => screen.getAllByText('Ingresos').at(-1)!.parentElement!
async function choosePeriod(label: string) {
  await userEvent.click(screen.getByRole('button', { name: 'Período' }))
  await userEvent.click(await screen.findByRole('button', { name: label }))
}

function renderFinancePage() {
  return render(
    <MemoryRouter>
      <FinancePage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  resetFakeDb(fake)
  localStorage.clear()
  online.value = true
  header.facilityId = null
  header.choice = true
  vi.mocked(fetchWithAuth).mockReset()
})
afterEach(() => vi.clearAllMocks())

describe('the monthly history follows the facility of the header', () => {
  it('asks for the consolidated list with no facility, and for the facility list with one', async () => {
    serve(currentBackend)
    const { result, rerender } = renderHook(() => useFinanceStatements())
    await waitFor(() => expect(result.current.statements).toHaveLength(1))
    expect(asked()).toEqual([STATEMENTS])
    expect(result.current.statements[0].id).toBe('st-all')

    header.facilityId = 'f-1'
    rerender()
    await waitFor(() => expect(result.current.statements[0]?.id).toBe('st-f1'))
    expect(asked()).toEqual([STATEMENTS, `${STATEMENTS}?facility=f-1`])

    header.facilityId = 'f-2'
    rerender()
    await waitFor(() => expect(result.current.statements[0]?.id).toBe('st-f2'))

    header.facilityId = null
    rerender()
    await waitFor(() => expect(result.current.statements[0]?.id).toBe('st-all'))
    expect(asked()).toEqual([
      STATEMENTS,
      `${STATEMENTS}?facility=f-1`,
      `${STATEMENTS}?facility=f-2`,
      STATEMENTS,
    ])
    expect(result.current.consolidatedOnly).toBe(false)
  })

  it('never shows the rows of the previous scope under the new one while it loads', async () => {
    let release: (r: Response) => void = () => {}
    vi.mocked(fetchWithAuth).mockImplementation(async (url) => {
      if (String(url) === STATEMENTS)
        return {
          ok: true,
          status: 200,
          headers: new Headers(),
          json: async () => ({ results: [ALL_ROW], next: null }),
        } as Response
      return new Promise<Response>((resolve) => {
        release = resolve
      })
    })
    const { result, rerender } = renderHook(() => useFinanceStatements())
    await waitFor(() => expect(result.current.statements[0]?.id).toBe('st-all'))

    header.facilityId = 'f-1'
    rerender()
    // From the very render the facility changes on: nothing of the consolidated list.
    expect(result.current.statements).toEqual([])
    expect(result.current.loading).toBe(true)

    release({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => ({ results: [F1_ROW], next: null }),
    } as Response)
    await waitFor(() => expect(result.current.statements[0]?.id).toBe('st-f1'))
    expect(result.current.loading).toBe(false)
  })
})

describe('the ranges follow the facility of the header', () => {
  it('sends the facility with the range and asks again when it changes', async () => {
    serve(currentBackend)
    header.facilityId = 'f-1'
    const { result, rerender } = renderHook(() => useRangeStatement('2026-11-01', '2026-11-12'))
    await waitFor(() => expect(result.current.statement?.id).toBe('range-f1'))
    expect(asked()).toEqual([`${RANGE}?start=2026-11-01&end=2026-11-12&facility=f-1`])

    header.facilityId = null
    rerender()
    expect(result.current.statement).toBeNull()
    await waitFor(() => expect(result.current.statement?.id).toBe('range-all'))
    expect(asked()[1]).toBe(`${RANGE}?start=2026-11-01&end=2026-11-12`)
  })

  it('the tab shows the list and the ranges of the facility', async () => {
    serve(currentBackend)
    header.facilityId = 'f-1'
    render(<StatementsTab planLevel="semilla" />)

    expect(await screen.findByText('Resultado del período')).toBeInTheDocument()
    expect(income()).toHaveTextContent('1.234')

    await choosePeriod('7 días')
    await waitFor(() => expect(income()).toHaveTextContent('4.321'))
    const urls = asked()
    expect(urls[0]).toBe(`${STATEMENTS}?facility=f-1`)
    expect(urls.find((u) => u.startsWith(RANGE))).toMatch(/&facility=f-1$/)
    expect(urls.every((u) => u.includes('facility=f-1'))).toBe(true)
  })
})

describe('a user limited to some facilities', () => {
  it('on "all facilities" keeps the explanation, with no error and no period control', async () => {
    serve(asRestrictedToF1)
    render(<StatementsTab planLevel="semilla" />)

    expect(await screen.findByText(/No tienes acceso al histórico de resultados/)).toBeVisible()
    // and is pointed at the picker, since the history of their own facilities is open
    expect(screen.getByText(/elige una de ellas en el selector de sede/)).toBeVisible()
    expect(screen.queryByText(/No se pudo cargar/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Período' })).toBeNull()
    // the server's wording, written for the API, is not what the screen shows
    expect(screen.queryByText(/\?facility=/)).toBeNull()
  })

  it('without a picker there is no hint pointing at one', async () => {
    serve(asRestrictedToF1)
    header.choice = false
    render(<StatementsTab planLevel="semilla" />)

    expect(await screen.findByText(/No tienes acceso al histórico de resultados/)).toBeVisible()
    expect(screen.queryByText(/selector de sede/)).toBeNull()
  })

  it('with one of their facilities active sees its history, ranges included', async () => {
    serve(asRestrictedToF1)
    header.facilityId = 'f-1'
    render(<StatementsTab planLevel="semilla" />)

    expect(await screen.findByText('Resultado del período')).toBeInTheDocument()
    expect(income()).toHaveTextContent('1.234')
    expect(screen.queryByText(/No tienes acceso/)).toBeNull()

    await choosePeriod('90 días')
    await waitFor(() => expect(income()).toHaveTextContent('4.321'))
    expect(screen.getByText('Patrimonio al día de hoy')).toBeInTheDocument()
  })

  it('with a facility that is not theirs gets the explanation, without the hint', async () => {
    serve(asRestrictedToF1)
    header.facilityId = 'f-2'
    render(<StatementsTab planLevel="semilla" />)

    expect(await screen.findByText(/No tienes acceso al histórico de resultados/)).toBeVisible()
    expect(screen.queryByText(/selector de sede/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Período' })).toBeNull()
    expect(asked()).toEqual([`${STATEMENTS}?facility=f-2`])
  })

  it('going from a range of their facility to "all facilities" lands on the explanation', async () => {
    serve(asRestrictedToF1)
    header.facilityId = 'f-1'
    const { rerender } = render(<StatementsTab planLevel="semilla" />)
    await choosePeriod('7 días')
    await waitFor(() => expect(income()).toHaveTextContent('4.321'))

    header.facilityId = null
    rerender(<StatementsTab planLevel="semilla" />)

    expect(await screen.findByText(/No tienes acceso al histórico de resultados/)).toBeVisible()
    expect(screen.queryByText('Resultado del período')).toBeNull()
    expect(screen.queryByText(/\?facility=/)).toBeNull()

    // and back on their facility the history and the control return
    header.facilityId = 'f-1'
    rerender(<StatementsTab planLevel="semilla" />)
    await waitFor(() => expect(income()).toHaveTextContent('4.321'))
    expect(screen.getByRole('button', { name: 'Período' })).toBeInTheDocument()
  })
})

describe('a backend from before the per-facility history', () => {
  it('the list falls back to the consolidated history and says it could not scope', async () => {
    serve(legacyBackend)
    const r = await loadStatements('f-1')

    expect(r.consolidatedOnly).toBe(true)
    expect(r.rows.map((s) => s.id)).toEqual(['st-all'])
    expect(asked()).toEqual([`${STATEMENTS}?facility=f-1`, STATEMENTS])
  })

  it('the range falls back the same way', async () => {
    vi.mocked(fetchWithAuth).mockImplementation(async (url) => {
      const u = String(url)
      const refused = u.includes('facility=')
      return {
        ok: !refused,
        status: refused ? 400 : 200,
        headers: new Headers(),
        json: async () => (refused ? LEGACY_REFUSAL : { ...RANGE_F1, id: 'range-all' }),
      } as Response
    })
    const r = await loadRangeStatement('2026-11-01', '2026-11-12', 'f-1')

    expect(r.consolidatedOnly).toBe(true)
    expect(r.row.id).toBe('range-all')
    expect(asked()).toEqual([
      `${RANGE}?start=2026-11-01&end=2026-11-12&facility=f-1`,
      `${RANGE}?start=2026-11-01&end=2026-11-12`,
    ])
  })

  it('with no facility there is nothing to fall back from', async () => {
    serve(legacyBackend)
    const r = await loadStatements(null)
    expect(r.consolidatedOnly).toBe(false)
    expect(asked()).toEqual([STATEMENTS])
  })

  it('an unknown facility on the current backend is an error, not a fallback', async () => {
    serve((url) =>
      url.includes('facility=')
        ? { status: 400, body: { detail: 'Sede no encontrada.' } }
        : list([ALL_ROW]),
    )
    await expect(loadStatements('f-gone')).rejects.toMatchObject({
      status: 400,
      message: 'Sede no encontrada.',
    })
    expect(asked()).toEqual([`${STATEMENTS}?facility=f-gone`])
  })

  it('a refused date of the range is a field error, not a fallback', async () => {
    serve(() => ({
      status: 400,
      body: {
        detail: 'Hay errores en los campos enviados.',
        errors: { end: ['La fecha final no puede ser futura.'] },
      },
    }))
    const failure = await loadRangeStatement('2026-11-01', '2026-11-30', 'f-1').catch((e) => e)
    expect(failure).toBeInstanceOf(ApiError)
    expect(asked()).toHaveLength(1)
  })

  it('a limited user still ends on the 403 of the consolidated history', async () => {
    serve((url) =>
      url.includes('facility=')
        ? { status: 400, body: LEGACY_REFUSAL }
        : { status: 403, body: { detail: 'Tu usuario está limitado a ciertas sedes.' } },
    )
    await expect(loadStatements('f-1')).rejects.toMatchObject({ status: 403 })
  })

  it('the page shows the consolidated history under the "always consolidated" explanation', async () => {
    serve(legacyBackend)
    header.facilityId = 'f-1'
    renderFinancePage()
    await userEvent.click(await screen.findByRole('tab', { name: /Histórico/ }))

    expect(await screen.findByText('Resultado del período')).toBeInTheDocument()
    expect(income()).toHaveTextContent('9.000')
    expect(
      await screen.findByText(/Esta sección es siempre consolidada: incluye todas las sedes/),
    ).toHaveTextContent('Finca Norte')
    // The facility scope chip lives only in the app header; the notice explains
    // that this older backend returned consolidated history for that request.
    expect(screen.queryByText(/Finca Norte · /)).toBeNull()
  })
})

describe('the page reflects the active facility scope via data and notices without an inline badge', () => {
  it('shows facility figures, keeps the unassigned-records notice and omits the inline scope chip', async () => {
    serve(currentBackend)
    header.facilityId = 'f-1'
    renderFinancePage()
    await userEvent.click(await screen.findByRole('tab', { name: /Histórico/ }))

    expect(await screen.findByText('Resultado del período')).toBeInTheDocument()
    expect(income()).toHaveTextContent('1.234')
    expect(screen.queryByText(/Finca Norte · /)).toBeNull()
    expect(screen.queryByText('Todas las sedes')).toBeNull()
    expect(screen.queryByText(/siempre consolidada/)).toBeNull()
    expect(
      screen.getByText(/Los registros sin sede asignada solo cuentan en el consolidado/),
    ).toBeInTheDocument()
  })

  it('shows consolidated figures with no facility picked and omits the inline scope chip', async () => {
    serve(currentBackend)
    renderFinancePage()
    await userEvent.click(await screen.findByRole('tab', { name: /Histórico/ }))

    expect(await screen.findByText('Resultado del período')).toBeInTheDocument()
    expect(income()).toHaveTextContent('9.000')
    expect(screen.queryByText('Todas las sedes')).toBeNull()
    expect(screen.queryByText(/siempre consolidada/)).toBeNull()
  })

  it('suppliers stay the one tab that is always consolidated', async () => {
    serve((url) => currentBackend(url) ?? list([]))
    header.facilityId = 'f-1'
    renderFinancePage()
    // Semilla has no suppliers tab: the notice never shows on the tabs it has.
    await userEvent.click(await screen.findByRole('tab', { name: /Histórico/ }))
    await screen.findByText('Resultado del período')
    expect(screen.queryByText(/siempre consolidada/)).toBeNull()
  })
})

describe('offline, each scope has its own saved history', () => {
  const savedList = (rows: BackendStatement[]) => JSON.stringify({ results: rows, next: null })
  const CLOSED_ALL = statement({
    id: 'closed-all',
    period_start: '2026-01-01',
    period_end: '2026-01-31',
    revenue_total: '900.00',
    is_closed: true,
  })
  const CLOSED_F1 = statement({
    id: 'closed-f1',
    facility: 'f-1',
    period_start: '2026-02-01',
    period_end: '2026-02-28',
    revenue_total: '100.00',
    is_closed: true,
  })
  // The Colombia month, the one the local statement is built for.
  const thisMonth = () => todayInBogota().slice(0, 7)

  beforeEach(() => {
    online.value = false
    localStorage.setItem(
      'tc_access',
      `h.${btoa(JSON.stringify({ user_id: 'u', tenant_id: 't' }))}.s`,
    )
    writeStatusCache({ plan: 'semilla' })
    // What `fetchWithAuth` does without a connection: the saved answer of that
    // exact url, or an error when there is none.
    vi.mocked(fetchWithAuth).mockImplementation((url) => offlineFallback(String(url), 'GET'))
  })

  it('a facility reads its own saved list, never the consolidated one', async () => {
    await fake.api_cache.put({ key: STATEMENTS, body: savedList([CLOSED_ALL]), cached_at: 'x' })
    await fake.api_cache.put({
      key: `${STATEMENTS}?facility=f-1`,
      body: savedList([CLOSED_F1]),
      cached_at: 'x',
    })

    const f1 = await loadStatements('f-1')
    expect(f1.source).toBe('local')
    expect(f1.rows.map((s) => s.id)).toEqual(['local-' + thisMonth() + '-01', 'closed-f1'])
    expect(f1.rows.every((s) => s.facility === 'f-1')).toBe(true)

    const all = await loadStatements(null)
    expect(all.rows.map((s) => s.id)).toEqual(['local-' + thisMonth() + '-01', 'closed-all'])
    expect(all.rows.every((s) => s.facility === null)).toBe(true)
  })

  it('a facility never opened online shows this month only, not the consolidated history', async () => {
    await fake.api_cache.put({ key: STATEMENTS, body: savedList([CLOSED_ALL]), cached_at: 'x' })

    const f2 = await loadStatements('f-2')

    expect(f2.source).toBe('local')
    expect(f2.rows).toHaveLength(1)
    expect(f2.rows[0]).toMatchObject({ facility: 'f-2', period_type: 'mensual' })
    expect(f2.consolidatedOnly).toBe(false)
  })

  it('the consolidated history never opened does not borrow a facility list', async () => {
    await fake.api_cache.put({
      key: `${STATEMENTS}?facility=f-1`,
      body: savedList([CLOSED_F1]),
      cached_at: 'x',
    })

    const all = await loadStatements(null)

    expect(all.rows).toHaveLength(1)
    expect(all.rows[0].facility).toBeNull()
  })

  it('this month is recomputed for the facility on screen, with the server rule', async () => {
    const day = `${thisMonth()}-01`
    const batch = (id: string, facility: string | null, price: string) => ({
      id,
      date: day,
      product_type: 'leche',
      quantity: '1',
      sale_price: price,
      facility,
      deleted_at: null,
    })
    await fake.production_batches.put(batch('b1', 'f-1', '100'))
    await fake.production_batches.put(batch('b2', 'f-2', '20'))
    await fake.production_batches.put(batch('b3', null, '3'))
    await fake.sales.bulkPut([
      { id: 'sale-1', date: day, quantity: '1', unit_price: '100', total: '100', facility: 'f-1' },
      { id: 'sale-2', date: day, quantity: '1', unit_price: '20', total: '20', facility: 'f-2' },
      { id: 'sale-3', date: day, quantity: '1', unit_price: '3', total: '3', facility: null },
    ])

    header.facilityId = 'f-1'
    const { result, rerender } = renderHook(() => useFinanceStatements())
    await waitFor(() => expect(result.current.statements).toHaveLength(1))
    expect(result.current.source).toBe('local')
    expect(result.current.statements[0].revenueTotal).toBe(100)

    // a record with no facility only counts in the consolidated view
    header.facilityId = null
    rerender()
    await waitFor(() => expect(result.current.statements[0].revenueTotal).toBe(123))

    header.facilityId = 'f-2'
    rerender()
    expect(result.current.statements[0].revenueTotal).toBe(20)
  })

  it('the range is computed for the facility on screen', async () => {
    await fake.production_batches.put({
      id: 'b1',
      date: '2026-11-05',
      product_type: 'leche',
      quantity: '2',
      sale_price: '50',
      cost: '7',
      facility: 'f-1',
      deleted_at: null,
    })
    await fake.sales.bulkPut([
      {
        id: 'sale-f1',
        date: '2026-11-05',
        quantity: '2',
        unit_price: '50',
        total: '100',
        batch: 'b1',
        facility: 'f-1',
      },
      {
        id: 'sale-all',
        date: '2026-11-06',
        quantity: '1',
        unit_price: '900',
        total: '900',
        batch: 'b2',
        facility: null,
      },
    ])
    await fake.production_batches.put({
      id: 'b2',
      date: '2026-11-06',
      product_type: 'leche',
      quantity: '1',
      sale_price: '900',
      cost: '80',
      facility: null,
      deleted_at: null,
    })
    vi.mocked(fetchWithAuth).mockRejectedValue(new OfflineError())

    header.facilityId = 'f-1'
    const { result, rerender } = renderHook(() => useRangeStatement('2026-11-01', '2026-11-12'))
    await waitFor(() => expect(result.current.statement).not.toBeNull())
    expect(result.current.source).toBe('local')
    expect(result.current.statement).toMatchObject({ revenueTotal: 100, productionCosts: 7 })

    header.facilityId = null
    rerender()
    expect(result.current.statement).toMatchObject({ revenueTotal: 1000, productionCosts: 87 })
  })
})

describe('warming the saved history', () => {
  const facility = (id: string, over: Record<string, unknown> = {}) => ({
    id,
    name: id,
    type: 'farm',
    address: '',
    is_active: true,
    created_at: '',
    deleted_at: null,
    ...over,
  })
  const warmedLists = async () => {
    resetWarmCache()
    const get = vi.fn(async (_url: string) => new Response('{}'))
    const pages = vi.fn(async (_url: string) => [])
    await warmApiCache(get, pages as never, 1)
    return pages.mock.calls.map((c) => c[0]).filter((u) => u.startsWith(STATEMENTS))
  }

  it('saves the consolidated list and one per facility the header can pick', async () => {
    await fake.facilities.put(facility('f-1'))
    await fake.facilities.put(facility('f-2'))
    await fake.facilities.put(facility('f-off', { is_active: false }))
    await fake.facilities.put(facility('f-gone', { deleted_at: '2026-11-01T00:00:00Z' }))

    expect((await warmedLists()).sort()).toEqual(
      [STATEMENTS, `${STATEMENTS}?facility=f-1`, `${STATEMENTS}?facility=f-2`].sort(),
    )
  })

  it('with a single facility there is no picker, so only the consolidated list', async () => {
    await fake.facilities.put(facility('f-1'))
    expect(await warmedLists()).toEqual([STATEMENTS])
  })

  it('asks for the very url the tab reads, or the saved copy would never be found', () => {
    for (const id of ['f-1', '0b0e7c1e-6f5d-4f0c-9d43-2f4b8a1c9e10', 'a b&c'])
      expect(facilityStatementsUrl(id)).toBe(withFacility(STATEMENTS, id))
  })
})
