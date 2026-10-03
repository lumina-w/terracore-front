import { describe, it, expect } from 'vitest'
import {
  FacilityRequiredError,
  assertRowsHaveFacility,
  resolveWriteFacility,
  writableFacilities,
} from '@/lib/facilityGuard'
import type { Facility } from '@/features/facilities/types'
import {
  ONBOARDING_STEPS,
  hideGuide,
  isGuideHidden,
  pendingSteps,
  profileComplete,
} from '@/lib/onboarding'

const north: Facility = {
  id: 'f-north',
  name: 'Finca Norte',
  type: 'farm',
  address: '',
  is_active: true,
  created_at: '',
}
const south: Facility = { ...north, id: 'f-south', name: 'Finca Sur' }
const closed: Facility = { ...north, id: 'f-closed', name: 'Cerrada', is_active: false }

describe('resolveWriteFacility', () => {
  it('uses the facility the record already carries', () => {
    expect(resolveWriteFacility('f-south', 'f-north', [north, south])).toBe('f-south')
  })

  it('uses the facility picked in the header', () => {
    expect(resolveWriteFacility(null, 'f-north', [north, south])).toBe('f-north')
  })

  it('uses the only facility of the tenant when the header picker is hidden', () => {
    // A Semilla tenant has exactly one: the picker hides below two, so there is
    // never an active id, and the record must still go there.
    expect(resolveWriteFacility(undefined, null, [north])).toBe('f-north')
    expect(resolveWriteFacility(null, null, [north, closed])).toBe('f-north')
  })

  it('refuses with "none" when the tenant has no facility to write to', () => {
    for (const list of [[], [closed]]) {
      try {
        resolveWriteFacility(null, null, list)
        expect.unreachable()
      } catch (e) {
        expect(e).toBeInstanceOf(FacilityRequiredError)
        expect((e as FacilityRequiredError).reason).toBe('none')
        expect((e as FacilityRequiredError).message).toMatch(/Crea tu primera sede/)
      }
    }
  })

  it('refuses with "choose" when there are several and the header is on "all"', () => {
    try {
      resolveWriteFacility(null, null, [north, south])
      expect.unreachable()
    } catch (e) {
      expect((e as FacilityRequiredError).reason).toBe('choose')
    }
  })

  it('never offers an inactive facility', () => {
    expect(writableFacilities([north, closed])).toEqual([north])
  })
})

describe('assertRowsHaveFacility', () => {
  it('passes when every row has one', () => {
    expect(() => assertRowsHaveFacility([{ facility: 'a' }, { facility: 'b' }])).not.toThrow()
  })

  it('refuses a file with a row that has none, before anything is sent', () => {
    expect(() => assertRowsHaveFacility([{ facility: 'a' }, { facility: null }])).toThrow(
      FacilityRequiredError,
    )
    expect(() => assertRowsHaveFacility([{}])).toThrow(FacilityRequiredError)
  })
})

describe('onboarding guide', () => {
  it('lists profile, users and facility, the facility being the required one', () => {
    expect(ONBOARDING_STEPS.map((s) => s.key)).toEqual(['profile', 'users', 'facility'])
    expect(ONBOARDING_STEPS.filter((s) => s.required).map((s) => s.key)).toEqual(['facility'])
  })

  it('leads each step to a Spanish route', () => {
    expect(ONBOARDING_STEPS.map((s) => s.href)).toEqual([
      null,
      '/usuarios?invitar=1',
      '/sedes?nueva=1',
    ])
  })

  it('treats the profile as complete only with name, phone and company', () => {
    expect(profileComplete(null)).toBe(false)
    expect(profileComplete({ full_name: 'Ana', phone: '+57 3001234567', farm_name: '' })).toBe(
      false,
    )
    expect(
      profileComplete({ full_name: 'Ana', phone: '+57 3001234567', farm_name: 'La Aurora' }),
    ).toBe(true)
  })

  it('keeps only the steps still to do', () => {
    expect(
      pendingSteps({ profile: true, users: false, facility: false }).map((s) => s.key),
    ).toEqual(['users', 'facility'])
    expect(pendingSteps({ profile: true, users: true, facility: true })).toEqual([])
  })

  it('remembers a hidden guide per user', () => {
    localStorage.clear()
    expect(isGuideHidden('u1')).toBe(false)
    hideGuide('u1')
    expect(isGuideHidden('u1')).toBe(true)
    expect(isGuideHidden('u2')).toBe(false)
  })
})
