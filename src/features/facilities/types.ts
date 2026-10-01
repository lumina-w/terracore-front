export const FACILITY_TYPES = ['farm', 'room', 'pen', 'other'] as const

export type FacilityType = (typeof FACILITY_TYPES)[number]

export const FACILITY_TYPE_LABEL: Record<FacilityType, string> = {
  farm: 'Finca',
  room: 'Sala',
  pen: 'Corral',
  other: 'Otro',
}

/**
 * Shape of /api/v1/facilities/. The API already speaks the field names the UI
 * needs, so this module has no fromBackend/toBackend mappers.
 */
export interface Facility {
  id: string
  name: string
  type: FacilityType
  address: string
  is_active: boolean
  created_at: string
  /** True while a change of this facility waits in the outbox to reach the server. */
  _dirty?: boolean
}

export type FacilityDraft = Pick<Facility, 'name' | 'type' | 'address' | 'is_active'>

/**
 * Row of /api/v1/facilities/permissions/: which facilities a user can reach.
 *
 * The API also returns a `role` field, deliberately left out here. The backend
 * states it is reserved and not used for authorization yet: the effective role
 * is still User.role, global per user. Exposing it would invite building UI for
 * per-facility roles that nothing enforces.
 */
export interface FacilityPermission {
  id: string
  user: string
  facility: string
  created_at: string
  /** Role of the user (`admin`, `operator`, `readonly`), as the row carries it. */
  user_role?: string
  /** True for an admin: reaches every facility by role, with no row to grant. */
  has_all_access?: boolean
  /** True while the grant waits in the queue of deferred actions. */
  _pending?: boolean
}
