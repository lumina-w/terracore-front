import { useCallback } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { blocks, facilityLockOf, type FacilityLock } from '@/lib/facilityLock'
import { useFacilities } from '@/hooks/useFacilities'

/**
 * `lockOf(facilityId)` for the rows of a list: whether the record's facility is
 * deactivated or deleted (see `lib/facilityLock.ts`). Nothing is locked while
 * the facilities are still loading, so a slow read never dims a whole list.
 */
export function useFacilityLock(): (facilityId: string | null | undefined) => FacilityLock | null {
  const { facilities, loading } = useFacilities()
  return useCallback(
    (facilityId) => (loading ? null : facilityLockOf(facilityId, facilities)),
    [facilities, loading],
  )
}

/** Modal kinds that change the record they open on. `detail` and `history` only read it. */
const EDIT_KINDS = new Set(['edit', 'exit', 'revert', 'stock', 'note'])

type RowModal = { kind: string; row?: unknown } | null

/**
 * Wraps a page's `setModal` so no button (row, card, detail modal) opens an edit
 * or delete of a record whose facility blocks it: `notify` gets the reason
 * instead. `lockOfRow` says the lock of the row a modal opens on.
 */
export function useLockedModalSetter<M extends RowModal, R>(
  setModal: Dispatch<SetStateAction<M>>,
  lockOfRow: (row: R) => FacilityLock | null,
  notify: (message: string) => void,
): Dispatch<SetStateAction<M>> {
  return useCallback(
    (next: SetStateAction<M>) => {
      if (typeof next !== 'function' && next && 'row' in next && next.row) {
        const action = next.kind === 'delete' ? 'delete' : EDIT_KINDS.has(next.kind) ? 'edit' : null
        const lock = action ? lockOfRow(next.row as R) : null
        if (action && blocks(lock, action)) {
          notify(lock!.message)
          return
        }
      }
      setModal(next)
    },
    [setModal, lockOfRow, notify],
  )
}
