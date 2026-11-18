import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import {
  addDaysISO,
  isNextDoseDueWithin,
  isNextDoseExpired,
  localToday,
  nextDoseState,
} from '@/features/salud-animal/doseStatus'
import { dashboardMetrics, type LocalSnapshot } from '@/lib/localMetrics'
import { fromBackend, toBackend, vacunasToCSV } from '@/features/salud-animal/saludService'
import { VacunacionesMensual } from '@/components/SaludAnimal/VacunacionesMensual'
import type { VacunaRecord } from '@/features/salud-animal/types'

const TODAY = '2026-09-15'

const rec = (proxima: string, extra: Partial<VacunaRecord> = {}) => ({
  proxima,
  proximaAplicada: false,
  resultado: 'exitoso' as const,
  ...extra,
})

describe('next dose rules, independent of the first dose result', () => {
  it('counts an exitoso record whose next dose is in 5 or in 30 days', () => {
    const in5 = rec('2026-09-20')
    const in30 = rec('2026-10-15')
    expect(isNextDoseDueWithin(in5, 5, TODAY)).toBe(true)
    expect(isNextDoseDueWithin(in5, 30, TODAY)).toBe(true)
    expect(isNextDoseDueWithin(in30, 5, TODAY)).toBe(false)
    expect(isNextDoseDueWithin(in30, 30, TODAY)).toBe(true)
    expect(isNextDoseDueWithin(rec('2026-10-16'), 30, TODAY)).toBe(false)
    expect(isNextDoseDueWithin(rec(TODAY), 5, TODAY)).toBe(true)
  })

  it('a next dose that passed and was applied is ignored; not applied it is overdue', () => {
    expect(isNextDoseExpired(rec('2026-09-01', { proximaAplicada: true }), TODAY)).toBe(false)
    expect(isNextDoseExpired(rec('2026-09-01'), TODAY)).toBe(true)
    expect(nextDoseState(rec('2026-09-01', { proximaAplicada: true }), TODAY)).toBe('aplicada')
    expect(nextDoseState(rec('2026-09-01'), TODAY)).toBe('vencida')
    expect(nextDoseState(rec('2026-09-20'), TODAY)).toBe('por-vencer')
    expect(nextDoseState(rec('2027-01-01'), TODAY)).toBe('pendiente')
    expect(nextDoseState(rec('-'), TODAY)).toBe('sin-fecha')
  })

  it('an applied next dose is never due soon either', () => {
    expect(isNextDoseDueWithin(rec('2026-09-20', { proximaAplicada: true }), 30, TODAY)).toBe(false)
  })

  it('uses the local calendar date, not UTC', () => {
    // 22:30 in Colombia (UTC-5) is already the next day in UTC.
    const local = new Date(2026, 8, 15, 22, 30)
    expect(localToday(local)).toBe('2026-09-15')
    expect(addDaysISO('2026-09-30', 1)).toBe('2026-10-01')
  })
})

describe('mappers', () => {
  it('reads and sends next_dose_applied, false by default', () => {
    const base = {
      id: 'v1',
      code: 'VAC-001',
      animal: 'a1',
      vaccine_name: 'Aftosa',
      applied_at: '2026-01-01',
      expires_at: '2026-12-01',
      responsible: 'u1',
      result: 'exitoso' as const,
      dose: '2',
      unit: 'ml',
    }
    expect(fromBackend(base).proximaAplicada).toBe(false)
    expect(fromBackend({ ...base, next_dose_applied: true }).proximaAplicada).toBe(true)
    expect(toBackend(fromBackend({ ...base, next_dose_applied: true })).next_dose_applied).toBe(
      true,
    )
    expect(toBackend({ ...fromBackend(base) }).next_dose_applied).toBe(false)
  })

  it('exports the flag as Sí/No', () => {
    const record = fromBackend({
      id: 'v',
      code: 'V',
      animal: 'a',
      vaccine_name: 'X',
      applied_at: '2026-01-01',
      expires_at: '2026-02-01',
      responsible: '',
      result: 'exitoso',
      dose: '1',
      unit: 'ml',
      next_dose_applied: true,
    })
    const csv = vacunasToCSV([record], [], [])
    expect(csv.split('\n')[0]).toContain('Próxima dosis aplicada')
    expect(csv.split('\n')[1]).toContain('Sí')
  })
})

describe('local dashboard metrics', () => {
  const snap = (vaccines: Record<string, unknown>[]) =>
    ({
      // The vaccines' animal, still in the herd.
      animals: [{ id: 'a' }],
      supplies: [],
      tools: [],
      batches: [],
      vaccines,
      purchases: [],
      losses: [],
    }) as unknown as LocalSnapshot

  it('counts exitoso records by next dose, ignoring the applied ones that passed', () => {
    const m = dashboardMetrics(
      snap([
        { id: '1', animal: 'a', expires_at: '2026-09-20', result: 'exitoso' },
        { id: '2', animal: 'a', expires_at: '2026-10-15', result: 'exitoso' },
        { id: '3', animal: 'a', expires_at: '2026-09-01', result: 'exitoso' },
        {
          id: '4',
          animal: 'a',
          expires_at: '2026-09-01',
          result: 'exitoso',
          next_dose_applied: true,
        },
        {
          id: '5',
          animal: 'a',
          expires_at: '2026-09-20',
          result: 'exitoso',
          next_dose_applied: true,
        },
      ]),
      null,
      TODAY,
    )
    expect(m.vaccines_expired).toBe(1)
    expect(m.vaccines_due_soon).toBe(2)
  })
})

describe('calendar placement', () => {
  const records = [
    {
      _uuid: 'p',
      id: 'VAC-1',
      vacuna: 'Pendiente',
      animalId: 'a',
      proxima: '2026-09-20',
      proximaAplicada: false,
    },
    {
      _uuid: 'd',
      id: 'VAC-2',
      vacuna: 'Aplicada',
      animalId: 'a',
      proxima: '2026-09-21',
      proximaAplicada: true,
    },
  ] as unknown as VacunaRecord[]

  it('shows an unapplied next dose on its day and hides an applied one', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 15, 10, 0))
    render(
      <VacunacionesMensual
        monthView={{ year: 2026, month: 8 }}
        records={records}
        animals={[]}
        loading={false}
        onPrev={() => {}}
        onNext={() => {}}
        onToday={() => {}}
        onAnimalDetail={() => {}}
      />,
    )
    vi.useRealTimers()
    expect(screen.getByText(/Pendiente/)).toBeInTheDocument()
    expect(screen.queryByText(/Aplicada/)).not.toBeInTheDocument()
  })
})
