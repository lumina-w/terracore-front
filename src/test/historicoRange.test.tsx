import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('@/lib/db', async () => (await import('./fakeDexie')).fakeDbModule())
vi.mock('dexie-react-hooks', async () => (await import('./liveQuery')).liveQueryModule())
const online = vi.hoisted(() => ({ value: true }))
vi.mock('@/hooks/useOnlineStatus', () => ({ useOnlineStatus: () => online.value }))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({ facilityId: 'f-1', activeFacility: null, facilities: [] }),
  useFacilityChoice: () => true,
}))
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  fetchAllPages: vi.fn(),
  getStoredToken: () => localStorage.getItem('tc_access'),
}))

import { db } from '@/lib/db'
import { fetchWithAuth } from '@/services/auth'
import { OfflineError } from '@/lib/apiCache'
import { writeStatusCache } from '@/lib/statusCache'
import { StatementsTab } from '@/features/finance/StatementsTab'
import { rangeFieldErrors, useRangeStatement } from '@/hooks/useFinance'
import { PeriodBar } from '@/components/shared/PeriodBar'
import { HISTORY_PERIODS, PRODUCTION_PERIODS } from '@/components/shared/periods'
import {
  MAX_RANGE_DAYS,
  presetRange,
  rangeErrorText,
  resolveHistoryRange,
  validateRange,
} from '@/lib/periodRange'
import { rangeStatement, type LocalSnapshot } from '@/lib/localMetrics'
import { resetFakeDb, type FakeDb } from './fakeDexie'

const fake = db as unknown as FakeDb
const TODAY = '2026-10-06'

describe('presets end today, today included', () => {
  it('Semana is the last 7 days, 3 meses 90 and 6 meses 180', () => {
    expect(presetRange('7d', TODAY)).toEqual({ start: '2026-09-30', end: TODAY })
    expect(presetRange('90d', TODAY)).toEqual({ start: '2026-07-09', end: TODAY })
    expect(presetRange('180d', TODAY)).toEqual({ start: '2026-04-10', end: TODAY })
    expect(presetRange('month', TODAY)).toBeNull()
    expect(presetRange('custom', TODAY)).toBeNull()
  })

  it('crosses a month and a year boundary', () => {
    expect(presetRange('7d', '2026-01-03')?.start).toBe('2025-12-28')
  })
})

describe('custom range validation', () => {
  it('needs both dates', () => {
    expect(validateRange('', '', TODAY)).toEqual({
      start: 'Elige la fecha de inicio.',
      end: 'Elige la fecha final.',
    })
    expect(validateRange('2026-10-01', '', TODAY)?.end).toBe('Elige la fecha final.')
  })

  it('the end cannot be before the start, nor after today', () => {
    expect(validateRange('2026-10-05', '2026-10-01', TODAY)?.end).toMatch(/anterior/)
    expect(validateRange('2026-10-01', '2026-10-07', TODAY)?.end).toMatch(/futura/)
    expect(validateRange('2026-10-01', TODAY, TODAY)).toBeNull()
    expect(validateRange(TODAY, TODAY, TODAY)).toBeNull()
  })

  it('spans at most 366 days', () => {
    expect(MAX_RANGE_DAYS).toBe(366)
    expect(validateRange('2025-10-06', TODAY, TODAY)).toBeNull() // 366 days
    expect(validateRange('2025-10-05', TODAY, TODAY)?.end).toMatch(/366/)
  })

  it('resolves the range to load, nothing while it is invalid', () => {
    expect(resolveHistoryRange('custom', '2026-10-01', TODAY, TODAY)).toEqual({
      start: '2026-10-01',
      end: TODAY,
    })
    expect(resolveHistoryRange('custom', '2026-10-09', TODAY, TODAY)).toBeNull()
    expect(rangeErrorText(validateRange('', '', TODAY))).toBe('Elige la fecha de inicio.')
    expect(rangeErrorText(null)).toBeNull()
  })
})

describe('the shared period control', () => {
  it('Histórico offers Mensual, Semana, 3 meses, 6 meses and Rango; Producción keeps its own', () => {
    expect(HISTORY_PERIODS.map((o) => o.label)).toEqual([
      'Mensual',
      'Semana',
      '3 meses',
      '6 meses',
      'Rango',
    ])
    expect(PRODUCTION_PERIODS.map((o) => o.label)).toEqual([
      '7 días',
      '30 días',
      '90 días',
      'Año',
      'Personalizado',
    ])
  })

  it('shows the date range and its error only for the custom option', () => {
    const props = {
      setPeriod: () => {},
      customFrom: '2026-10-01',
      customTo: '2026-10-02',
      setCustomFrom: () => {},
      setCustomTo: () => {},
      options: HISTORY_PERIODS,
      max: TODAY,
      error: 'La fecha final no puede ser futura.',
    }
    const { rerender } = render(<PeriodBar period="7d" {...props} />)
    expect(screen.queryByRole('alert')).toBeNull()
    rerender(<PeriodBar period="custom" {...props} />)
    expect(screen.getByRole('alert')).toHaveTextContent('futura')
  })
})

describe('Histórico online', () => {
  beforeEach(() => {
    resetFakeDb(fake)
    localStorage.clear()
    online.value = true
    vi.mocked(fetchWithAuth).mockReset()
  })
  afterEach(() => vi.clearAllMocks())

  const STATEMENT = {
    id: 'range-1',
    period_start: '2026-09-30',
    period_end: TODAY,
    period_type: 'personalizado',
    plan_level: 'semilla',
    revenue_total: '1500.00',
    revenue_by_product: {},
    health_expenses: '0.00',
    expenses_total: '200.00',
    net_profit: '1300.00',
    inventory_value: '0.00',
    livestock_value: '0.00',
    estimated_equity: '0.00',
    animal_sales: '1500.00',
    equity_as_of: 'today',
    equity_note: 'El patrimonio es el de hoy (nota del servidor).',
    is_closed: false,
    generated_at: null,
  }

  it('Semana asks the range endpoint for the facility on screen and says the patrimonio is today’s', async () => {
    vi.mocked(fetchWithAuth).mockImplementation(async (url) => {
      const u = String(url)
      const body = u.includes('/statements/range/') ? STATEMENT : { results: [], next: null }
      return { ok: true, status: 200, headers: new Headers(), json: async () => body } as Response
    })
    render(<StatementsTab planLevel="semilla" />)
    await userEvent.click(await screen.findByRole('tab', { name: 'Semana' }))

    expect(await screen.findByText('Patrimonio al día de hoy')).toBeInTheDocument()
    // the server's note is what the card shows
    expect(screen.getByText('El patrimonio es el de hoy (nota del servidor).')).toBeInTheDocument()
    const rangeCall = vi
      .mocked(fetchWithAuth)
      .mock.calls.map((c) => String(c[0]))
      .find((u) => u.includes('/statements/range/'))!
    // scoped like the monthly list: the header's facility travels with the range
    expect(rangeCall).toMatch(/start=\d{4}-\d{2}-\d{2}&end=\d{4}-\d{2}-\d{2}&facility=f-1$/)
  })

  it('maps a 400 on the dates to the field message under the pickers', async () => {
    vi.mocked(fetchWithAuth).mockImplementation(async (url) => {
      if (String(url).includes('/statements/range/'))
        return {
          ok: false,
          status: 400,
          headers: new Headers(),
          json: async () => ({
            detail: 'Hay errores en los campos enviados.',
            errors: { end: ['La fecha final no puede ser futura.'] },
          }),
        } as Response
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({ results: [], next: null }),
      } as Response
    })
    render(<StatementsTab planLevel="semilla" />)
    await userEvent.click(await screen.findByRole('tab', { name: 'Rango' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'La fecha final no puede ser futura.',
    )
    expect(rangeFieldErrors({ errors: { start: ['a'] } })).toEqual({ start: 'a', end: undefined })
  })

  it('a restricted user (403) gets the server message and no period control', async () => {
    vi.mocked(fetchWithAuth).mockImplementation(async (url) => {
      if (String(url).includes('/statements/range/'))
        return {
          ok: false,
          status: 403,
          headers: new Headers(),
          json: async () => ({ detail: 'Tu cuenta está limitada a algunas sedes.' }),
        } as Response
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({ results: [], next: null }),
      } as Response
    })
    render(<StatementsTab planLevel="semilla" />)
    await userEvent.click(await screen.findByRole('tab', { name: 'Semana' }))
    expect(await screen.findByText('Tu cuenta está limitada a algunas sedes.')).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Semana' })).toBeNull()
  })

  it('keeps the monthly list as the default option', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => ({ results: [], next: null }),
    } as Response)
    render(<StatementsTab planLevel="semilla" />)
    expect(await screen.findByRole('tab', { name: 'Mensual', selected: true })).toBeInTheDocument()
    const urls = vi.mocked(fetchWithAuth).mock.calls.map((c) => String(c[0]))
    expect(urls.some((u) => u.includes('/statements/range/'))).toBe(false)
  })
})

describe('Histórico offline', () => {
  beforeEach(() => {
    resetFakeDb(fake)
    localStorage.clear()
    online.value = false
    localStorage.setItem(
      'tc_access',
      `h.${btoa(JSON.stringify({ user_id: 'u', tenant_id: 't' }))}.s`,
    )
    writeStatusCache({ plan: 'semilla' })
    vi.mocked(fetchWithAuth).mockReset()
    vi.mocked(fetchWithAuth).mockRejectedValue(new OfflineError())
  })

  it('computes the range from Dexie for the facility on screen, with the equity of today', async () => {
    await fake.animals.put({
      id: 'a1',
      purchase_price: '1000',
      acquired_at: '2026-10-02',
      facility: 'f-1',
      deleted_at: null,
    })
    await fake.animals.put({
      id: 'a2',
      purchase_price: '500',
      acquired_at: '2026-10-03',
      facility: 'f-2',
      deleted_at: null,
      exit_reason: 'venta',
      sale_value: '800',
      exited_at: '2026-10-04',
      health_status: 'sano',
    })
    await fake.animals.put({
      id: 'a3',
      purchase_price: '700',
      acquired_at: '2026-06-01',
      facility: null,
      deleted_at: null,
    })
    const { result } = renderHook(() => useRangeStatement('2026-09-30', TODAY))

    await waitFor(() => expect(result.current.statement).not.toBeNull())
    const s = result.current.statement!
    expect(result.current.source).toBe('local')
    // f-1 only, like the server with `?facility=`: a2 (bought and sold in f-2)
    // and a3 (no facility) are not part of it
    expect(s.animalExpenses).toBe(1000)
    expect(s.animalSales).toBe(0)
    expect(s.revenueTotal).toBe(0)
    expect(s.equityAsOf).toBe('today')
    expect(s.periodType).toBe('personalizado')
  })

  it('the offline view says Semilla insumos and the patrimonio are approximate', async () => {
    render(<StatementsTab planLevel="semilla" />)
    await userEvent.click(await screen.findByRole('tab', { name: '3 meses' }))
    expect(await screen.findByText(/son aproximados/)).toBeInTheDocument()
    expect(
      screen.getByText(/Sin conexión: estas cifras se calculan en este dispositivo/),
    ).toBeInTheDocument()
  })

  it('rangeStatement leaves the sale out of a range that does not contain its exit date', () => {
    const snap = {
      animals: [{ id: 'a', exit_reason: 'venta', sale_value: 10, exited_at: '2026-01-01' }],
      supplies: [],
      tools: [],
      batches: [],
      vaccines: [],
      purchases: [],
      losses: [],
    } as unknown as LocalSnapshot
    expect(rangeStatement(snap, 'semilla', '2026-09-30', TODAY, null).animal_sales).toBe('0.00')
    expect(rangeStatement(snap, 'semilla', '2025-12-31', '2026-01-02', null).animal_sales).toBe(
      '10.00',
    )
  })
})
