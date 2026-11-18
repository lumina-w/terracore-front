import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useEffect } from 'react'
import { act, render } from '@testing-library/react'
import { FacilityProvider, useActiveFacility } from '@/context/facility-context'

vi.mock('@/context/auth-context', () => ({ useAuth: () => ({ token: 't' }) }))
vi.mock('@/hooks/useFacilities', () => ({
  useFacilities: () => ({
    facilities: [
      { id: 'a', name: 'Norte', is_active: true },
      { id: 'b', name: 'Sur', is_active: true },
    ],
    loading: false,
  }),
}))

const seen: { ctx: ReturnType<typeof useActiveFacility> | null } = { ctx: null }
function Probe() {
  const value = useActiveFacility()
  useEffect(() => {
    seen.ctx = value
  })
  return null
}
const ctx = new Proxy({} as ReturnType<typeof useActiveFacility>, {
  get: (_t, key) => (seen.ctx as unknown as Record<string | symbol, unknown>)[key],
})

describe('FacilityProvider consolidated choice', () => {
  beforeEach(() => localStorage.clear())

  it('remembers that the user picked "Todas las sedes" on purpose', () => {
    render(
      <FacilityProvider>
        <Probe />
      </FacilityProvider>,
    )
    expect(ctx.consolidatedChosen).toBe(false)
    act(() => ctx.setFacilityId(null))
    expect(ctx.consolidatedChosen).toBe(true)
    expect(localStorage.getItem('tc_facility_all_chosen')).toBe('1')
  })

  it('forgets it when a facility is picked again', () => {
    localStorage.setItem('tc_facility_all_chosen', '1')
    render(
      <FacilityProvider>
        <Probe />
      </FacilityProvider>,
    )
    expect(ctx.consolidatedChosen).toBe(true)
    act(() => ctx.setFacilityId('a'))
    expect(ctx.consolidatedChosen).toBe(false)
    expect(localStorage.getItem('tc_facility_all_chosen')).toBeNull()
  })
})
