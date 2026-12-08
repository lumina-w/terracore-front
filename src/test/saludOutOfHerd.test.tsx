import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, renderHook, screen, waitFor, within } from '@testing-library/react'
import React from 'react'

// A next dose of an animal that left the herd (given de baja, dead or deleted)
// never alerts, mirroring the backend's `VaccineRecord.animal_in_herd`.
vi.mock('dexie-react-hooks', async () => {
  const React = await import('react')
  return {
    useLiveQuery: (querier: () => unknown, deps: unknown[] = []) => {
      const [value, setValue] = React.useState<unknown>(undefined)
      React.useEffect(() => {
        Promise.resolve(querier()).then(setValue)
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, deps)
      return value
    },
  }
})
vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
vi.mock('@/hooks/useOnlineStatus', () => ({ useOnlineStatus: () => false }))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({ facilityId: null }),
}))

import { db } from '@/lib/db'
import { useSaludAnimal } from '@/hooks/useSaludAnimal'
import {
  isNextDoseDueWithin,
  isNextDoseExpired,
  nextDoseState,
} from '@/features/salud-animal/doseStatus'
import { buildAnimalSummary } from '@/features/salud-animal/animalSummary'
import { HealthSummaryCards } from '@/components/SaludAnimal/HealthSummaryCards'
import { VacunacionesMensual } from '@/components/SaludAnimal/VacunacionesMensual'
import { localToday, addDaysISO } from '@/features/salud-animal/doseStatus'
import type { VacunaRecord } from '@/features/salud-animal/types'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb
const TODAY = localToday()

const record = (id: string, animal: string, days: number) => ({
  id,
  code: id,
  animal,
  vaccine_name: 'Aftosa',
  applied_at: `${addDaysISO(TODAY, -60)}T08:00:00`,
  expires_at: addDaysISO(TODAY, days),
  result: 'exitoso',
  responsible: '',
  dose: '1',
  unit: 'ml',
  next_dose_applied: false,
})

describe('dose predicates', () => {
  const past = { proxima: addDaysISO(TODAY, -3), proximaAplicada: false }
  const soon = { proxima: addDaysISO(TODAY, 3), proximaAplicada: false }

  it('do not alert once the animal left the herd', () => {
    expect(isNextDoseExpired({ ...past, enHato: false }, TODAY)).toBe(false)
    expect(isNextDoseDueWithin({ ...soon, enHato: false }, 30, TODAY)).toBe(false)
    expect(isNextDoseExpired(past, TODAY)).toBe(true)
    expect(isNextDoseDueWithin(soon, 30, TODAY)).toBe(true)
  })

  it('keep showing the state of the date on the record itself', () => {
    expect(nextDoseState({ ...past, enHato: false }, TODAY)).toBe('vencida')
  })
})

describe('useSaludAnimal', () => {
  beforeEach(() => resetFakeDb(fake))

  it('marks the records of sold, dead and deleted animals as out of the herd', async () => {
    await fake.animals.bulkPut([
      { id: 'act', health_status: 'sano', exit_reason: null },
      { id: 'ven', health_status: 'sano', exit_reason: 'venta' },
      { id: 'mue', health_status: 'fallecido', exit_reason: 'muerte' },
      { id: 'bor', health_status: 'sano', exit_reason: null, deleted_at: '2026-01-01' },
    ])
    await fake.vaccine_records.bulkPut(
      ['act', 'ven', 'mue', 'bor', 'unknown'].map((a) => record(`r-${a}`, a, -5)),
    )

    const { result } = renderHook(() => useSaludAnimal())
    await waitFor(() => expect(result.current.vacunas).toHaveLength(5))

    const byAnimal = Object.fromEntries(result.current.vacunas.map((v) => [v.animalId, v]))
    expect(byAnimal.act.is_expired).toBe(true)
    // Not in the cache: not known to have left, it keeps alerting.
    expect(byAnimal.unknown.is_expired).toBe(true)
    for (const gone of ['ven', 'mue', 'bor']) {
      expect(byAnimal[gone].enHato).toBe(false)
      expect(byAnimal[gone].is_expired).toBe(false)
      expect(isNextDoseExpired(byAnimal[gone])).toBe(false)
    }
  })
})

const vac = (over: Partial<VacunaRecord>): VacunaRecord => ({
  _uuid: 'v',
  id: 'VAC-1',
  animalId: 'a1',
  vacuna: 'Aftosa',
  aplicada: `${addDaysISO(TODAY, -60)}T08:00:00`,
  dosis: 1,
  unidad: 'ml',
  veterinario: '',
  proxima: addDaysISO(TODAY, -2),
  resultado: 'exitoso',
  proximaAplicada: false,
  is_expired: true,
  is_due_soon: false,
  ...over,
})

describe('screens', () => {
  const animals = [
    { _uuid: 'a1', id: 'BOV-1', nombre: 'Lucera', especie: 'Bovino', raza: 'x', estado: 'Sano' },
  ]

  it('the KPI cards and the per-animal row leave the exited animal out', () => {
    const rows = [vac({ _uuid: 'in' }), vac({ _uuid: 'out', enHato: false })]
    render(<HealthSummaryCards historial={rows} animals={animals} />)
    const card = screen.getByText('Vacunas vencidas').closest('div')!.parentElement!
    expect(within(card).getByText('1')).toBeInTheDocument()

    const summary = buildAnimalSummary({ _uuid: 'a1' }, [vac({ enHato: false })], TODAY)
    expect(summary.vencidas).toBe(0)
    expect(summary.hasExpired).toBe(false)
  })

  it('the calendar does not schedule the next dose of an exited animal', () => {
    const [y, m] = TODAY.split('-').map(Number)
    const day = `${TODAY.slice(0, 7)}-15`
    const rows = [
      vac({ _uuid: 'in', proxima: day }),
      vac({ _uuid: 'out', proxima: day, enHato: false, animalId: 'a1' }),
    ]
    render(
      <VacunacionesMensual
        monthView={{ year: y, month: m - 1 }}
        records={rows}
        animals={animals}
        onPrev={() => {}}
        onNext={() => {}}
        onToday={() => {}}
        onAnimalDetail={() => {}}
      />,
    )
    expect(screen.getAllByText(/Lucera/)).toHaveLength(1)
  })
})

void React
