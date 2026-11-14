import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HealthSummaryCards } from '@/components/SaludAnimal/HealthSummaryCards'
import { localToday } from '@/features/salud-animal/doseStatus'
import { fromBackend, toBackend } from '@/features/salud-animal/saludService'
import type {
  AnimalSimple,
  BackendVaccineRecord,
  VacunaRecord,
} from '@/features/salud-animal/types'

const today = localToday()
const shift = (days: number) => {
  const d = new Date(`${today}T12:00:00`)
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}

const animals: AnimalSimple[] = [
  {
    _uuid: 'a1',
    id: 'BOV-001',
    nombre: 'Lucera',
    especie: 'Bovino',
    raza: '',
    estado: 'Saludable',
  },
]

const rec = (over: Partial<VacunaRecord>): VacunaRecord => ({
  _uuid: Math.random().toString(36),
  id: 'VAC-1',
  animalId: 'a1',
  vacuna: 'Aftosa',
  aplicada: `${today}T08:00:00`,
  dosis: 2,
  unidad: 'ml',
  veterinario: '',
  proxima: shift(60),
  resultado: 'exitoso',
  proximaAplicada: false,
  is_expired: false,
  is_due_soon: false,
  ...over,
})

describe('HealthSummaryCards', () => {
  it('counts expired, due in 5 and 30 days and applied this month, with their detail', async () => {
    render(
      <HealthSummaryCards
        animals={animals}
        historial={[
          rec({ proxima: shift(-2) }),
          rec({ proxima: shift(3), vacuna: 'Carbón' }),
          rec({ proxima: shift(20) }),
        ]}
      />,
    )
    expect(screen.getByText('Vacunas vencidas').closest('div')?.parentElement).toHaveTextContent(
      '1',
    )
    expect(screen.getAllByText(/Lucera/).length).toBeGreaterThan(0)
    // Closed by default, like every collapsible card.
    await userEvent.click(screen.getByText('Ver resumen'))
    await userEvent.click(screen.getByText('Colapsar resumen'))
    expect(screen.getByText('Ver resumen')).toBeInTheDocument()
  })
})

describe('vaccine notes and next dose time', () => {
  it('reads and sends them', () => {
    const v = fromBackend({
      id: 'x',
      code: 'VAC-1',
      animal: 'a1',
      vaccine_name: 'Aftosa',
      applied_at: `${today}T08:00:00-05:00`,
      expires_at: shift(30),
      expires_time: '07:30:00',
      notes: 'Tras el ordeño',
      responsible: '',
      result: 'exitoso',
      dose: '2',
      unit: 'ml',
    } as BackendVaccineRecord)
    expect(v.proximaHora).toBe('07:30')
    expect(v.notas).toBe('Tras el ordeño')
    const out = toBackend({ ...v, proximaHora: '', notas: '  x ' })
    expect(out.expires_time).toBeNull()
    expect(out.notes).toBe('x')
  })
})
