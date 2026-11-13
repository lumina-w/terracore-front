import type { Facility } from '@/features/facilities/types'

export type FacilityOption = Pick<Facility, 'id' | 'name'> & { is_active?: boolean }

/**
 * When the Sede field shows and what it starts with. A tenant with exactly one
 * active facility (Semilla) creates there and cannot change it (`locked`). With
 * several, a new record takes the header's facility (`useWriteFacility`), so the
 * field only shows on edit. Call it once per form, before the draft state.
 */
export function facilityFieldState(
  facilities: FacilityOption[],
  initialFacility: string | null | undefined,
  isEdit: boolean,
) {
  const active = facilities.filter((f) => f.is_active !== false)
  const only = active.length === 1 ? active[0] : null
  const locked = !!only && (!isEdit || initialFacility === only.id)
  return {
    only,
    locked,
    shown: locked || (isEdit && facilities.length > 0),
    defaultId: only?.id ?? '',
  }
}
