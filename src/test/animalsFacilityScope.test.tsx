import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { AnimalsSummaryCards } from '@/components/animals/AnimalsSummaryCards'

// Mock the facility context
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: vi.fn(),
}))

// Mock fetchWithAuth
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
}))

import { useActiveFacility } from '@/context/facility-context'
import { fetchWithAuth } from '@/services/auth'
import type { Animal } from '@/features/animales/types'

describe('F4.1: AnimalsSummaryCards vaccine fetch with facility scope', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('should include facility parameter when facility is active', async () => {
    const facilityId = 'test-facility-123'
    const mockFacilityHook = useActiveFacility as ReturnType<typeof vi.fn>
    mockFacilityHook.mockReturnValue({
      facilityId,
      activeFacility: { id: facilityId, name: 'Test Facility' },
      facilities: [],
    })

    const mockFetchWithAuth = fetchWithAuth as ReturnType<typeof vi.fn>
    mockFetchWithAuth.mockResolvedValue({
      ok: true,
      json: async () => ({ results: [] }),
    })

    const mockAnimals: Partial<Animal>[] = [
      { _uuid: '1', nombre: 'Animal 1', tipo: 'Bovino', salud: 'Saludable' },
    ]

    render(
      <AnimalsSummaryCards
        animalsLoading={false}
        refreshTrigger={0}
        animals={mockAnimals as Animal[]}
        totalAnimals={1}
      />,
    )

    await waitFor(() => {
      expect(mockFetchWithAuth).toHaveBeenCalledWith(
        expect.stringContaining('facility=' + facilityId),
      )
    })
  })

  it('should not include facility parameter when facility is null (consolidated view)', async () => {
    const mockFacilityHook = useActiveFacility as ReturnType<typeof vi.fn>
    mockFacilityHook.mockReturnValue({
      facilityId: null,
      activeFacility: null,
      facilities: [],
    })

    const mockFetchWithAuth = fetchWithAuth as ReturnType<typeof vi.fn>
    mockFetchWithAuth.mockResolvedValue({
      ok: true,
      json: async () => ({ results: [] }),
    })

    const mockAnimals: Partial<Animal>[] = [
      { _uuid: '1', nombre: 'Animal 1', tipo: 'Bovino', salud: 'Saludable' },
    ]

    render(
      <AnimalsSummaryCards
        animalsLoading={false}
        refreshTrigger={0}
        animals={mockAnimals as Animal[]}
        totalAnimals={1}
      />,
    )

    await waitFor(() => {
      expect(mockFetchWithAuth).toHaveBeenCalledWith('/api/v1/health/vaccines/?due_soon=true')
    })
  })

  it('should re-fetch when facility changes', async () => {
    const mockFacilityHook = useActiveFacility as ReturnType<typeof vi.fn>
    const mockFetchWithAuth = fetchWithAuth as ReturnType<typeof vi.fn>

    mockFetchWithAuth.mockResolvedValue({
      ok: true,
      json: async () => ({ results: [] }),
    })

    const mockAnimals: Partial<Animal>[] = [
      { _uuid: '1', nombre: 'Animal 1', tipo: 'Bovino', salud: 'Saludable' },
    ]

    // First render with facility A
    mockFacilityHook.mockReturnValue({
      facilityId: 'facility-a',
      activeFacility: null,
      facilities: [],
    })

    const { rerender } = render(
      <AnimalsSummaryCards
        animalsLoading={false}
        refreshTrigger={0}
        animals={mockAnimals as Animal[]}
        totalAnimals={1}
      />,
    )

    await waitFor(() => {
      expect(mockFetchWithAuth).toHaveBeenCalledWith(expect.stringContaining('facility=facility-a'))
    })

    const firstCallCount = mockFetchWithAuth.mock.calls.length

    // Change to facility B
    mockFacilityHook.mockReturnValue({
      facilityId: 'facility-b',
      activeFacility: null,
      facilities: [],
    })

    rerender(
      <AnimalsSummaryCards
        animalsLoading={false}
        refreshTrigger={0}
        animals={mockAnimals as Animal[]}
        totalAnimals={1}
      />,
    )

    await waitFor(() => {
      expect(mockFetchWithAuth.mock.calls.length).toBeGreaterThan(firstCallCount)
      expect(mockFetchWithAuth).toHaveBeenCalledWith(expect.stringContaining('facility=facility-b'))
    })
  })
})
