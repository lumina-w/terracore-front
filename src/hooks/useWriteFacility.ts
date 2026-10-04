import { useCallback } from 'react'
import { useActiveFacility } from '@/context/facility-context'
import {
  announceFacilityRequired,
  isFacilityRequiredError,
  resolveWriteFacility,
} from '@/lib/facilityGuard'

/**
 * Returns `resolve(candidate?)`: the facility a new record (or an import) is
 * saved in. Throws a `FacilityRequiredError` (and opens the dialog that leads to
 * creating or choosing a facility) when there is none, so every creation hook
 * refuses the same way, online and offline. See `lib/facilityGuard.ts`.
 */
export function useWriteFacility() {
  const { facilityId, facilities } = useActiveFacility()
  return useCallback(
    (candidate?: string | null): string => {
      try {
        return resolveWriteFacility(candidate, facilityId, facilities)
      } catch (e) {
        if (isFacilityRequiredError(e)) announceFacilityRequired(e.reason)
        throw e
      }
    },
    [facilityId, facilities],
  )
}

/**
 * For the CSV imports: returns `stamp(rows)`, which gives every row without a
 * facility of its own (no "Sede" column, or a blank cell) the one a manual create
 * would use. Throws `FacilityRequiredError` (opening the dialog) when a row needs
 * one and there is none, before any request or outbox entry is made.
 */
export function useStampImportFacility() {
  const resolve = useWriteFacility()
  return useCallback(
    <T extends { facility?: string | null }>(rows: T[]): T[] => {
      if (rows.every((r) => r.facility)) return rows
      const fallback = resolve()
      return rows.map((r) => (r.facility ? r : { ...r, facility: fallback }))
    },
    [resolve],
  )
}
