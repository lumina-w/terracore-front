import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { AnimalsSummaryCards } from '@/components/animals/AnimalsSummaryCards'
import type { Animal } from '@/features/animales/types'

vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({ facilityId: null, activeFacility: null, facilities: [] }),
}))
vi.mock('@/services/auth', () => ({ fetchWithAuth: vi.fn() }))

import { fetchWithAuth } from '@/services/auth'

describe('AnimalsSummaryCards boosters', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('reads every page of due boosters, not only the first one', async () => {
    const mock = fetchWithAuth as ReturnType<typeof vi.fn>
    mock
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          results: [{ id: 'v1', expires_at: '2099-01-01' }],
          next: 'http://127.0.0.1:8000/api/v1/health/vaccines/?due_soon=true&page=2',
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ results: [{ id: 'v2', expires_at: '2099-01-01' }], next: null }),
      })

    render(
      <AnimalsSummaryCards
        animalsLoading={false}
        refreshTrigger={0}
        animals={[] as Animal[]}
        totalAnimals={0}
      />,
    )

    await waitFor(() => expect(mock).toHaveBeenCalledTimes(2))
    expect(mock).toHaveBeenNthCalledWith(1, '/api/v1/health/vaccines/?due_soon=true')
    expect(mock).toHaveBeenNthCalledWith(2, '/api/v1/health/vaccines/?due_soon=true&page=2')
  })

  it('excludes boosters of exited or deceased animals', async () => {
    const tomorrow = new Date(Date.now() + 86400_000).toISOString().slice(0, 10)
    const mock = fetchWithAuth as ReturnType<typeof vi.fn>
    mock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        results: [
          { id: 'v1', animal: 'a-live', expires_at: tomorrow, next_dose_applied: false },
          { id: 'v2', animal: 'a-dead', expires_at: tomorrow, next_dose_applied: false },
          { id: 'v3', animal: 'a-sold', expires_at: tomorrow, next_dose_applied: false },
        ],
        next: null,
      }),
    })

    const animals = [
      { _uuid: 'a-live', tipo: 'Bovino', salud: 'Saludable', exit_reason: null },
      { _uuid: 'a-dead', tipo: 'Bovino', salud: 'Fallecido', exit_reason: 'muerte' },
      { _uuid: 'a-sold', tipo: 'Bovino', salud: 'Saludable', exit_reason: 'venta' },
    ] as Animal[]

    render(
      <AnimalsSummaryCards
        animalsLoading={false}
        refreshTrigger={0}
        animals={animals}
        totalAnimals={3}
      />,
    )

    await waitFor(() =>
      expect(screen.getByText('por aplicar · 1 en menos de 5 días')).toBeInTheDocument(),
    )
    const healthBar = screen.getByRole('img', { name: 'Distribución por estado de salud' })
    expect(healthBar.querySelector('[data-key="fallecido"]')).not.toBeNull()
  })
})
