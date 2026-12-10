import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'

const access = vi.hoisted(() => ({ crops: false, animals: true }))

vi.mock('@/services/auth', () => ({ fetchWithAuth: vi.fn(), fetchAllPages: vi.fn() }))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({ facilityId: null, activeFacility: null, facilities: [] }),
}))
vi.mock('@/hooks/useOnlineStatus', () => ({ useOnlineStatus: () => true }))
vi.mock('@/hooks/useModuleAccess', () => ({ useModuleAccess: () => access }))
vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())

import { fetchWithAuth } from '@/services/auth'
import { ProfitabilityTab } from '@/features/finance/ProfitabilityTab'
import { animalProfitability, type LocalSnapshot } from '@/lib/localMetrics'

const empty = (): LocalSnapshot => ({
  animals: [],
  supplies: [],
  tools: [],
  batches: [],
  vaccines: [],
  purchases: [],
  losses: [],
})

describe('animalProfitability (offline mirror of /finance/animal-profitability/)', () => {
  const snap: LocalSnapshot = {
    ...empty(),
    animals: [
      {
        id: 'a1',
        code: 'BOV-001',
        name: 'Lucera',
        type: 'bovino',
        breed: 'Holstein',
        facility: 'f1',
        purchase_price: '400000.00',
        exit_reason: 'venta',
        sale_value: '700000.00',
        exited_at: '2026-10-18',
      },
      {
        id: 'a2',
        code: 'BOV-002',
        type: 'bovino',
        facility: 'f2',
        purchase_price: '200000',
        exit_reason: 'venta',
        sale_value: '0',
        exited_at: '2026-11-02',
      },
      { id: 'a3', code: 'BOV-003', facility: 'f1', purchase_price: '500000', exit_reason: null },
      {
        id: 'a4',
        code: 'BOV-004',
        facility: 'f1',
        purchase_price: '300000',
        exit_reason: 'muerte',
        sale_value: '0',
        exited_at: '2026-11-05',
      },
    ],
    vaccines: [
      {
        id: 'v1',
        animal: 'a1',
        treatment_cost: '25000',
        dose_quantity: '2',
        dose_unit_cost: '5000',
      },
      { id: 'v2', animal: 'a1', treatment_cost: '15000.00' },
      { id: 'v3', animal: 'a3', treatment_cost: '9000' },
    ],
  }

  it('is sale minus purchase and health, for sold animals only, newest sale first', () => {
    const { results, count } = animalProfitability(snap, null)
    expect(count).toBe(2)
    expect(results.map((r) => r.code)).toEqual(['BOV-002', 'BOV-001'])
    const lucera = results[1]
    expect(lucera).toMatchObject({
      ingresos: 700000,
      costo_compra: 400000,
      costo_salud: 50000,
      costos_total: 450000,
      utilidad: 250000,
      margen_pct: 35.71,
    })
    expect(results[0]).toMatchObject({ ingresos: 0, utilidad: -200000, margen_pct: null })
  })

  it('cuts by facility like the server', () => {
    expect(animalProfitability(snap, 'f1').results.map((r) => r.code)).toEqual(['BOV-001'])
    expect(animalProfitability(snap, 'f3').results).toEqual([])
  })
})

describe('Rentabilidad por animal', () => {
  beforeEach(() => {
    vi.mocked(fetchWithAuth).mockReset()
    access.crops = false
    access.animals = true
  })

  function serve(results: unknown[]) {
    vi.mocked(fetchWithAuth).mockImplementation(
      async (url) =>
        ({
          ok: true,
          status: 200,
          headers: new Headers(),
          // The batch costs (every plan now) answer their own list.
          json: async () =>
            String(url).includes('/finance/batch-costs/')
              ? []
              : {
                  facility: null,
                  count: results.length,
                  results,
                  calculo: 'Texto del servidor.',
                },
        }) as unknown as Response,
    )
  }

  it('lists each sold animal with its sale, costs, profit and margin', async () => {
    serve([
      {
        animal: 'a1',
        code: 'BOV-001',
        name: 'Lucera',
        type: 'bovino',
        breed: 'Holstein',
        acquired_at: '2026-07-01',
        exited_at: '2026-10-18',
        facility: null,
        ingresos: 700000,
        costo_compra: 400000,
        costo_salud: 40000,
        costos_total: 440000,
        utilidad: 260000,
        margen_pct: 37.14,
      },
    ])
    render(<ProfitabilityTab />)

    const row = (await screen.findByText('BOV-001')).closest('tr') as HTMLElement
    expect(screen.getByText('Rentabilidad por animal')).toBeInTheDocument()
    expect(screen.getByText('Texto del servidor.')).toBeInTheDocument()
    expect(within(row).getByText(/^Lucera/)).toBeInTheDocument()
    expect(within(row).getByText('Bovino · Holstein')).toBeInTheDocument()
    expect(row).toHaveTextContent('260.000')
    expect(row).toHaveTextContent('37')
    const urls = vi.mocked(fetchWithAuth).mock.calls.map((c) => String(c[0]))
    expect(urls.some((u) => u.includes('/finance/animal-profitability/'))).toBe(true)
    expect(urls.some((u) => u.includes('/finance/crop-profitability/'))).toBe(false)
  })

  it('explains the empty state when nothing was sold', async () => {
    serve([])
    render(<ProfitabilityTab />)
    expect(await screen.findByText(/Sin animales vendidos/)).toBeInTheDocument()
  })

  it('stays out of a farm without animals', async () => {
    access.animals = false
    access.crops = true
    serve([])
    render(<ProfitabilityTab />)
    expect(await screen.findByText('Rentabilidad por cultivo')).toBeInTheDocument()
    expect(screen.queryByText('Rentabilidad por animal')).toBeNull()
  })
})
