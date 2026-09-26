import type { Facility } from '@/features/facilities/types'

export type FacilityOption = { value: string; label: string }

/** Value of the "no facility" option: the record then only counts in the consolidated view. */
export const NO_FACILITY = ''

const NO_FACILITY_LABEL = 'Sin sede (solo en el consolidado)'

/**
 * Facilities a purchase or a loss can be assigned to, for the form selector.
 *
 * - Only active facilities are offered. The ids in `keep` (the value the
 *   record already had, the facility active in the header) stay listed even if
 *   that facility is inactive, so opening a form never moves a record by itself.
 * - "Sin sede" is offered only in the consolidated view (`activeFacilityId`
 *   null), or when the record being edited already has none. With a facility
 *   active, a record without one would vanish from the list it was created in,
 *   which is the same reason the hooks stamp the active facility on create.
 *
 * The list is the tenant's facilities as `/facilities/` returns them: that
 * endpoint does not say which ones a restricted user may reach, so the backend
 * stays the authority on that.
 */
export function facilityOptions(
  facilities: Facility[],
  activeFacilityId: string | null,
  keep: Array<string | null> = [],
): FacilityOption[] {
  const kept = new Set(keep.filter((id): id is string => Boolean(id)))
  if (activeFacilityId) kept.add(activeFacilityId)

  const options = facilities
    .filter((f) => f.is_active || kept.has(f.id))
    .map((f) => ({ value: f.id, label: f.name }))
    .sort((a, b) => a.label.localeCompare(b.label))

  // A kept id the list does not know (deleted meanwhile) still needs an option,
  // or the select would show a different facility than the one the draft holds.
  for (const id of kept) {
    if (!options.some((o) => o.value === id)) options.push({ value: id, label: 'Sede actual' })
  }

  const allowNone = activeFacilityId === null || keep.includes(null)
  return allowNone ? [{ value: NO_FACILITY, label: NO_FACILITY_LABEL }, ...options] : options
}
