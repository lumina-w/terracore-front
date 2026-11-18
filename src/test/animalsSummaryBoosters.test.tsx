import { describe, it, expect, vi } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { AnimalsSummaryCards } from '@/components/animals/AnimalsSummaryCards'
import type { Animal } from '@/features/animales/types'

vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({ facilityId: null, activeFacility: null, facilities: [] }),
}))
vi.mock('@/services/auth', () => ({ fetchWithAuth: vi.fn() }))

import { fetchWithAuth } from '@/services/auth'

describe('AnimalsSummaryCards boosters', () => {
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
})
