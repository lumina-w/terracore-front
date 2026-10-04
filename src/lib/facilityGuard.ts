import type { Facility } from '@/features/facilities/types'

/**
 * A facility is mandatory: no module creates a record, and no import adds rows,
 * without one (the backend answers 400 `facility_required`, `/sync/` rejects
 * the entry). This is the same rule checked on the device first, so it also
 * holds offline, from the facilities saved in Dexie and the one on screen.
 *
 * Existing records with no facility are not touched: the rule is for new writes.
 */

export const FACILITY_REQUIRED_CODE = 'facility_required'

/** Fired when a write is refused for lack of a facility; `FacilityRequiredModal` listens. */
export const FACILITY_REQUIRED_EVENT = 'tc:facility-required'

/**
 * - `none`: the tenant has no facility to write to: create the first one.
 * - `choose`: there are several and the header is on "all": pick one.
 */
export type FacilityRequiredReason = 'none' | 'choose'

export const FACILITY_REQUIRED_MSG: Record<FacilityRequiredReason, string> = {
  none: 'Crea tu primera sede para poder guardar registros. Ve a Sedes y agrega una.',
  choose: 'Elige una sede para guardar este registro.',
}

export class FacilityRequiredError extends Error {
  readonly code = FACILITY_REQUIRED_CODE
  readonly reason: FacilityRequiredReason

  constructor(reason: FacilityRequiredReason) {
    super(FACILITY_REQUIRED_MSG[reason])
    this.name = 'FacilityRequiredError'
    this.reason = reason
  }
}

export function isFacilityRequiredError(e: unknown): e is FacilityRequiredError {
  return e instanceof FacilityRequiredError
}

/** Facilities a record can be assigned to: never an inactive one. */
export function writableFacilities(facilities: Facility[]): Facility[] {
  return facilities.filter((f) => f.is_active)
}

/**
 * The facility a new record is saved in, or a `FacilityRequiredError`.
 *
 * In order: the one the record already carries (a form field, a CSV "Sede"
 * column), the one picked in the header, and the only one the tenant has (a
 * Semilla tenant has exactly one, and the header picker hides itself below two,
 * so there `activeId` is always null). With several facilities and the header
 * on "all", it has to be chosen.
 */
export function resolveWriteFacility(
  candidate: string | null | undefined,
  activeId: string | null,
  facilities: Facility[],
): string {
  if (candidate) return candidate
  if (activeId) return activeId
  const pickable = writableFacilities(facilities)
  if (pickable.length === 1) return pickable[0].id
  throw new FacilityRequiredError(pickable.length === 0 ? 'none' : 'choose')
}

/** Asks the app to open the "facility required" dialog. Safe outside a browser. */
export function announceFacilityRequired(reason: FacilityRequiredReason): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(FACILITY_REQUIRED_EVENT, { detail: { reason } }))
}

/**
 * Last line of the imports: every row has to carry a facility by the time it
 * reaches the API or the outbox. The pages stamp them; this refuses to send a
 * row that slipped through, instead of letting the server reject the file.
 */
export function assertRowsHaveFacility(rows: Array<{ facility?: unknown }>): void {
  if (rows.some((r) => !r.facility)) throw new FacilityRequiredError('choose')
}
