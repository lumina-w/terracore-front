import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { fetchAllPages } from '@/services/auth'

vi.mock('@/services/auth', () => ({ fetchAllPages: vi.fn().mockResolvedValue([]) }))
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
  nacimiento: '2024-03-21',
  peso: 445,
  salud: 'Saludable',
  ubicacion: 'Potrero 1',
  facility: 'f1',
  purchase_price: 2500000,
  acquired_at: '2024-04-01',
}

describe('animal detail', () => {
  it('shows the sede, the location and the date the animal came in', () => {
    render(<AnimalDetailModal animal={base} isOpen onClose={() => {}} />)
    expect(screen.getByText('Finca El Rancho')).toBeInTheDocument()
    expect(screen.getByText('Potrero 1')).toBeInTheDocument()
    expect(screen.getByText('Ingreso al hato')).toBeInTheDocument()
    expect(screen.getByText('1 abr 2024')).toBeInTheDocument()
    expect(screen.queryByText(/Dado de baja/)).not.toBeInTheDocument()
  })

  it('shows why and when an animal left the herd, with the sale value', () => {
    render(
      <AnimalDetailModal
        animal={{ ...base, exit_reason: 'venta', exited_at: '2026-10-02', sale_value: 3200000 }}
        isOpen
        onClose={() => {}}
      />,
    )
    expect(screen.getByText(/Dado de baja: Venta/)).toBeInTheDocument()
    expect(screen.getByText(/Vendido por \$3\.200\.000/)).toBeInTheDocument()
    // Sale 3.200.000 minus the 2.500.000 purchase (no health records here).
    expect(screen.getByText(/Ganancia: \$700\.000/)).toBeInTheDocument()
    expect(screen.getByText('Venta: + $3.200.000')).toBeInTheDocument()
    expect(screen.getByText('Compra: − $2.500.000')).toBeInTheDocument()
    expect(screen.getByText('Sanidad: − $0')).toBeInTheDocument()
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
  })

  it('lists no alert for a next dose that was already applied', async () => {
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
    expect(await screen.findByText(/Historial sanitario \(1\)/)).toBeInTheDocument()
    expect(screen.getByText('Rabia')).toBeInTheDocument()
    expect(screen.queryByText('Aftosa')).not.toBeInTheDocument()
  })
})
