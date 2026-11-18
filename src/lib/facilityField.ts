import type { Facility } from '@/features/facilities/types'

export type FacilityOption = Pick<Facility, 'id' | 'name'> & { is_active?: boolean }

/**
 * When the Sede field shows and what it starts with. A tenant with exactly one
 * active facility (Semilla) always uses it and cannot change it (`locked`). With
 * several, a new record takes the header's facility (`useWriteFacility`), so the
 * dropdown only shows on edit; on a create `FormFacility` copies the header's
 * facility into the draft, or asks for one when the header is on "all". Call it
 * once per form, before the draft state.
 */
export function facilityFieldState(
  facilities: FacilityOption[],
  _initialFacility: string | null | undefined,
  isEdit: boolean,
) {
  const active = facilities.filter((f) => f.is_active !== false)
  const only = active.length === 1 ? active[0] : null
  const locked = !!only
  return {
    only,
    locked,
    shown: locked || (isEdit && facilities.length > 0),
    defaultId: only?.id ?? '',
  }
}
