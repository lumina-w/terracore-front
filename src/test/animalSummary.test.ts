import { describe, expect, it } from 'vitest'
import { buildAnimalSummary } from '@/features/salud-animal/animalSummary'
import { fromBackend } from '@/features/salud-animal/saludService'
import type { BackendVaccineRecord, VacunaRecord } from '@/features/salud-animal/types'

const rec = (over: Partial<VacunaRecord>): VacunaRecord => ({
  _uuid: Math.random().toString(),
  id: 'VAC-001',
  animalId: 'a1',
  vacuna: 'Aftosa',
  aplicada: '2026-01-10',
  dosis: 2,
  unidad: 'ml',
  veterinario: 'Ana',
  proxima: '2026-07-10',
  resultado: 'exitoso',
  proximaAplicada: false,
  is_expired: false,
  is_due_soon: false,
  ...over,
})

describe('buildAnimalSummary', () => {
  it('counts applied and expired vaccines, the next one and who applied the latest', () => {
    const s = buildAnimalSummary(
      { _uuid: 'a1' },
      [
        rec({ aplicada: '2025-06-01', proxima: '2025-12-01', veterinario: 'Luis' }),
        rec({ aplicada: '2026-02-01', proxima: '2026-03-01', vacuna: 'Brucelosis' }),
        rec({ aplicada: '2026-03-15', proxima: '2026-04-20', vacuna: 'Rabia', veterinario: 'Ana' }),
        rec({ aplicada: '2026-01-01', proxima: '2026-02-01', proximaAplicada: true }),
        rec({ animalId: 'otro' }),
      ],
      '2026-04-01',
    )
    expect(s.aplicadas).toBe(4)
    expect(s.vencidas).toBe(2)
    expect(s.proximaVacuna).toBe('Rabia')
    expect(s.proxima).toBe('2026-04-20')
    expect(s.responsable).toBe('Ana')
    expect(s.hasExpired).toBe(true)
    expect(s.hasDueSoon).toBe(true)
  })

  it('is empty for an animal with no records', () => {
    const s = buildAnimalSummary({ _uuid: 'a1' }, [], '2026-04-01')
    expect(s).toMatchObject({ aplicadas: 0, vencidas: 0, proxima: null, responsable: '' })
  })

  it('does not break on a record synced without a responsible', () => {
    const synced = fromBackend({
      id: 'r1',
      code: 'VAC-009',
      animal: 'a1',
      applied_at: '2026-03-01',
      responsible: null,
      result: 'pendiente',
    } as unknown as BackendVaccineRecord)
    expect(synced.veterinario).toBe('')
    const s = buildAnimalSummary(
      { _uuid: 'a1' },
      [synced, rec({ aplicada: '2026-02-01' })],
      '2026-04-01',
    )
    expect(s.responsable).toBe('Ana')
  })

  it('shows the name of the responsible user, not their id', () => {
    const names = new Map([['user-7', 'Dra. Ana Pérez']])
    const s = buildAnimalSummary(
      { _uuid: 'a1' },
      [rec({ veterinario: 'user-7' })],
      '2026-04-01',
      (id) => names.get(id) ?? '',
    )
    expect(s.responsable).toBe('Dra. Ana Pérez')
  })

  it('leaves the responsible empty when the user is not known', () => {
    const s = buildAnimalSummary(
      { _uuid: 'a1' },
      [rec({ veterinario: 'gone' })],
      '2026-04-01',
      () => '',
    )
    expect(s.responsable).toBe('')
  })
})
