import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { fetchAllPages } from '@/services/auth'

vi.mock('@/services/auth', () => ({ fetchAllPages: vi.fn().mockResolvedValue([]) }))
const access = vi.hoisted(() => ({ profitability: true }))
vi.mock('@/hooks/useModuleAccess', () => ({ useModuleAccess: () => access }))
vi.mock('@/hooks/useRole', () => ({ useRole: () => ({ isAdmin: true }) }))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({ facilities: [{ id: 'f1', name: 'Finca El Rancho' }] }),
}))

import { AnimalDetailModal } from '@/components/animals/AnimalDetailModal'
import type { Animal } from '@/features/animales/types'

const base: Animal = {
  _uuid: 'u1',
  id: 'BOV-001',
  nombre: 'Lola',
  tipo: 'Bovino',
  raza: 'Holstein',
  sexo: 'Hembra',
  finalidades: ['leche'],
  nacimiento: '2024-03-21',
  peso: 445,
  salud: 'Saludable',
  ubicacion: 'Potrero 1',
  facility: 'f1',
  purchase_price: 2500000,
  acquired_at: '2024-04-01',
}

describe('animal detail', () => {
  it('shows essential operational info: header with sex, Ubicación y sede, purpose, investment, and notes next to investment when there is no mother', () => {
    const { rerender } = render(
      <AnimalDetailModal animal={{ ...base, note: 'Mansa' }} isOpen onClose={() => {}} />,
    )
    expect(screen.getByText('BOV-001 · Bovino Holstein · Hembra')).toBeInTheDocument()
    expect(screen.getByText('Ubicación y sede')).toBeInTheDocument()
    expect(screen.getByText('Potrero 1 · Finca El Rancho')).toBeInTheDocument()
    expect(screen.getByText('Finalidad')).toBeInTheDocument()
    expect(screen.getByText('Leche')).toBeInTheDocument()
    expect(screen.getByText('Inversión')).toBeInTheDocument()
    expect(screen.getByText('$2.500.000')).toBeInTheDocument()
    // Without mother: Notas sits inside the grid next to Inversión (only once)
    expect(screen.getAllByText('Notas')).toHaveLength(1)
    expect(screen.getByText('Mansa')).toBeInTheDocument()
    // Repetitive table fields are omitted
    expect(screen.queryByText('Fecha de nacimiento')).not.toBeInTheDocument()
    expect(screen.queryByText('Ingreso al hato')).not.toBeInTheDocument()
    expect(screen.queryByText('Madre')).not.toBeInTheDocument()
    expect(screen.queryByText(/Dado de baja/)).not.toBeInTheDocument()

    // With mother: Madre / ID appears in the grid with mother ID below name, and Notas moves to the bottom section (still once)
    rerender(
      <AnimalDetailModal
        animal={{ ...base, note: 'Mansa' }}
        motherName="Canela"
        motherId="BOV-000"
        isOpen
        onClose={() => {}}
      />,
    )
    expect(screen.getByText('Madre / ID')).toBeInTheDocument()
    expect(screen.getByText('Canela')).toBeInTheDocument()
    expect(screen.getByText('BOV-000')).toBeInTheDocument()
    expect(screen.getAllByText('Notas')).toHaveLength(1)
  })

  it('shows why and when an animal left the herd, its balance, Salud previa and Ingreso al hato without repeating Inversión', () => {
    render(
      <AnimalDetailModal
        animal={{
          ...base,
          salud: 'Fallecido',
          health_before_exit: 'Enfermo',
          exit_reason: 'venta',
          exited_at: '2026-10-02',
          sale_value: 3200000,
        }}
        isOpen
        onClose={() => {}}
      />,
    )
    expect(screen.getByText('Baja: Venta')).toBeInTheDocument()
    expect(screen.getByText('2 oct 2026')).toBeInTheDocument()
    expect(screen.getByText('Balance de la baja')).toBeInTheDocument()
    // Sale 3.200.000 minus the 2.500.000 purchase (no health records here).
    expect(screen.getByText(/Ganancia:/)).toHaveClass('text-success-foreground')
    expect(screen.getByText('$700.000')).toHaveClass('font-bold')
    expect(screen.getByText('+ $3.200.000')).toHaveClass('font-bold', 'text-success-foreground')
    expect(screen.getByText('− $2.500.000')).toHaveClass('font-bold', 'text-warning-foreground')
    expect(screen.getByText('− $0')).toHaveClass('font-bold', 'text-warning-foreground')
    expect(screen.getByText('Salud previa')).toBeInTheDocument()
    expect(screen.getByText('Enfermo')).toBeInTheDocument()
    expect(screen.getByText('Ingreso al hato')).toBeInTheDocument()
    expect(screen.getByText('1 abr 2024')).toBeInTheDocument()
    expect(screen.queryByText('Inversión')).not.toBeInTheDocument()
    expect(screen.queryByText('Sin vacunas próximas o vencidas.')).not.toBeInTheDocument()
  })

  it('keeps the gain of an exit for Profesional: Semilla sees the parts and the way up', () => {
    access.profitability = false
    try {
      render(
        <MemoryRouter>
          <AnimalDetailModal
            animal={{ ...base, exit_reason: 'venta', exited_at: '2026-10-02', sale_value: 3200000 }}
            isOpen
            onClose={() => {}}
          />
        </MemoryRouter>,
      )
      expect(screen.queryByText(/Ganancia/)).not.toBeInTheDocument()
      expect(screen.getByText('+ $3.200.000')).toBeInTheDocument()
      expect(
        screen.getByText('Con Profesional ves la ganancia o pérdida de cada animal.'),
      ).toBeInTheDocument()
    } finally {
      access.profitability = true
    }
  })

  it('shows the detail written for the reason Otro', () => {
    render(
      <AnimalDetailModal
        animal={{
          ...base,
          exit_reason: 'otro',
          exited_at: '2026-10-02',
          sale_value: 0,
          exit_note: 'Se donó a la vereda',
        }}
        isOpen
        onClose={() => {}}
      />,
    )
    expect(screen.getByText('Se donó a la vereda')).toBeInTheDocument()
    expect(screen.getByText(/Pérdida:/)).toHaveClass('text-warning-foreground')
    expect(screen.queryByText('Salud previa')).not.toBeInTheDocument()
  })

  it('lists the whole health history, with the due badge only on a pending dose', async () => {
    const soon = new Date()
    soon.setDate(soon.getDate() + 5)
    const day = `${soon.getFullYear()}-${String(soon.getMonth() + 1).padStart(2, '0')}-${String(soon.getDate()).padStart(2, '0')}`
    const dose = (id: string, applied: boolean) => ({
      id,
      code: id,
      animal: 'u1',
      vaccine_name: id === 'v1' ? 'Aftosa' : 'Rabia',
      applied_at: '2026-01-10',
      expires_at: day,
      next_dose_applied: applied,
      result: 'exitoso',
      dose: '2',
      unit: 'ml',
    })
    vi.mocked(fetchAllPages).mockResolvedValueOnce([dose('v1', true), dose('v2', false)])
    render(<AnimalDetailModal animal={base} isOpen onClose={() => {}} />)
    expect(await screen.findByText(/Historial sanitario \(2\)/)).toBeInTheDocument()
    expect(screen.getByText('Rabia')).toBeInTheDocument()
    expect(screen.getByText('Aftosa')).toBeInTheDocument()
    expect(screen.getAllByText('En 5 días')).toHaveLength(1)
  })

  it('shows Ir a vacuna pendiente only when a dose is overdue or due within 5 days, and Agregar vacuna for active animals', async () => {
    const user = userEvent.setup()
    const inDays = (n: number) => {
      const d = new Date()
      d.setDate(d.getDate() + n)
      return d.toISOString().slice(0, 10)
    }
    const makeDose = (id: string, name: string, offsetDays: number) => ({
      id,
      code: `VAC-${id}`,
      animal: base._uuid,
      vaccine_name: name,
      applied_at: '2026-01-01',
      expires_at: inDays(offsetDays),
      next_dose_applied: false,
      responsible: null,
      result: 'exitoso',
      dose: '2',
      unit: 'ml',
    })

    // 1. Only a non-urgent vaccine (in 12 days): Agregar vacuna is shown directly (single action), Ir a vacuna pendiente is absent.
    const onPending = vi.fn()
    const onRegister = vi.fn()
    vi.mocked(fetchAllPages).mockResolvedValueOnce([makeDose('v10', 'Brucelosis', 12)])
    const { unmount } = render(
      <AnimalDetailModal
        animal={base}
        isOpen
        onClose={() => {}}
        onGoToPendingVaccine={onPending}
        onRegisterVaccine={onRegister}
      />,
    )
    expect(await screen.findByText('Brucelosis')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Agregar vacuna' })).toBeInTheDocument()
    expect(screen.queryByText('Ir a vacuna pendiente')).not.toBeInTheDocument()
    unmount()

    // 2. Urgent vaccine (in 3 days): Ir a vacuna pendiente replaces Agregar vacuna so the pending one is handled first.
    vi.mocked(fetchAllPages).mockResolvedValueOnce([makeDose('v3', 'Aftosa', 3)])
    const { unmount: unmount2 } = render(
      <AnimalDetailModal
        animal={base}
        isOpen
        onClose={() => {}}
        onGoToPendingVaccine={onPending}
        onRegisterVaccine={onRegister}
      />,
    )
    expect(await screen.findByText('Aftosa')).toBeInTheDocument()
    expect(screen.queryByText('Agregar vacuna')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ir a vacuna pendiente' }))
    expect(onPending).toHaveBeenCalledWith(
      expect.objectContaining({ _uuid: 'v3', vacuna: 'Aftosa' }),
    )
    unmount2()

    // 3. Exited animal: neither vaccine action is offered.
    vi.mocked(fetchAllPages).mockResolvedValueOnce([makeDose('v1', 'Rabia', 1)])
    const { unmount: unmount3 } = render(
      <AnimalDetailModal
        animal={{ ...base, exit_reason: 'venta', exited_at: '2026-10-02', sale_value: 3000000 }}
        isOpen
        onClose={() => {}}
        onGoToPendingVaccine={onPending}
        onRegisterVaccine={onRegister}
      />,
    )
    expect(await screen.findByText('Rabia')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Más acciones' })).not.toBeInTheDocument()
    unmount3()

    // 4. Horizontal 3-column order (left -> right): Registrar nacimiento (tertiary), Agregar vacuna (secondary), Dar de baja (primary).
    vi.mocked(fetchAllPages).mockResolvedValueOnce([])
    render(
      <AnimalDetailModal
        animal={base}
        isOpen
        onClose={() => {}}
        onRegisterVaccine={onRegister}
        moreActions={[
          {
            label: 'Registrar nacimiento',
            icon: 'paw-print',
            variant: 'tertiary',
            onClick: () => {},
          },
          { label: 'Dar de baja', icon: 'log-out', variant: 'primary', onClick: () => {} },
        ]}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Más acciones' }))
    const items = screen.getAllByRole('menuitem')
    expect(items.map((el) => el.textContent)).toEqual([
      'Registrar nacimiento',
      'Agregar vacuna',
      'Dar de baja',
    ])
    expect(items[0].className).toContain('text-accent')
    expect(items[1].className).toContain('bg-accent')
    expect(items[2].className).toContain('bg-primary')
  })
})

describe('AnimalDetailModal health events', () => {
  const event = {
    id: 'ev-1',
    code: 'VAC-ev-1',
    animal: base._uuid,
    vaccine_name: 'Rabia',
    applied_at: '2026-01-01',
    expires_at: null,
    next_dose_applied: false,
    responsible: null,
    result: 'exitoso',
    dose: '2',
    unit: 'ml',
  }

  it('corrects an event from the animal: Editar and Eliminar per event', async () => {
    const user = userEvent.setup()
    const onEditEvent = vi.fn()
    const onDeleteEvent = vi.fn()
    vi.mocked(fetchAllPages).mockResolvedValueOnce([event])
    render(
      <AnimalDetailModal
        animal={base}
        isOpen
        onClose={() => {}}
        onEditEvent={onEditEvent}
        onDeleteEvent={onDeleteEvent}
      />,
    )
    expect(await screen.findByText('Rabia')).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: 'Editar' }).at(-1)!)
    expect(onEditEvent).toHaveBeenCalledWith(expect.objectContaining({ _uuid: 'ev-1' }))
    await user.click(screen.getAllByRole('button', { name: 'Eliminar' }).at(-1)!)
    expect(onDeleteEvent).toHaveBeenCalledWith(expect.objectContaining({ _uuid: 'ev-1' }))
  })

  it('shows no event actions when the page passes none', async () => {
    vi.mocked(fetchAllPages).mockResolvedValueOnce([event])
    render(<AnimalDetailModal animal={base} isOpen onClose={() => {}} />)
    expect(await screen.findByText('Rabia')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument()
  })
})
