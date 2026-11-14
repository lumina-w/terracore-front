import { useCallback, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'

type Entry = { kind: string; row?: unknown }

/** Modal kinds that only show a record: the screen a finished action returns to. */
const VIEW_KINDS = new Set(['detail', 'history'])

/** Modal kinds that remove their record, so nothing that showed it is reopened. */
const REMOVE_KINDS = new Set(['delete'])

function rowKey(row: unknown): unknown {
  if (row && typeof row === 'object') {
    const r = row as { _uuid?: unknown; id?: unknown }
    return r._uuid ?? r.id ?? row
  }
  return row
}

function sameEntry(a: Entry, b: Entry) {
  return a.kind === b.kind && rowKey(a.row) === rowKey(b.row)
}

/**
 * A page's modal state with memory of where each modal was opened from, so
 * leaving a modal lands on the one the user was on before (info, then edit,
 * then cancel: the info modal is back).
 *
 * - `setModal(next)` over an open modal stacks `next` on top of it (the same
 *   kind on the same record replaces it instead).
 * - `setModal(null)` is "back": a cancel, Escape or a click outside closes only
 *   the top modal and shows the previous one.
 * - `finish()` is for an action that completed: it returns to the nearest view
 *   modal (`detail`, `history`) and skips the forms in between. After a delete
 *   it also skips every modal of the deleted record.
 */
export function useModalHistory<M extends Entry>(): [
  M | null,
  Dispatch<SetStateAction<M | null>>,
  () => void,
] {
  const [stack, setStack] = useState<M[]>([])

  const setModal = useCallback<Dispatch<SetStateAction<M | null>>>((next) => {
    setStack((s) => {
      const top = s.length ? s[s.length - 1] : null
      const value = typeof next === 'function' ? next(top) : next
      if (value === null) return s.slice(0, -1)
      if (top && sameEntry(top, value)) return [...s.slice(0, -1), value]
      return [...s, value]
    })
  }, [])

  const finish = useCallback(() => {
    setStack((s) => {
      if (!s.length) return s
      const done = s[s.length - 1]
      let rest = s.slice(0, -1)
      if (REMOVE_KINDS.has(done.kind) && done.row !== undefined) {
        const gone = rowKey(done.row)
        rest = rest.filter((e) => e.row === undefined || rowKey(e.row) !== gone)
      }
      while (rest.length && !VIEW_KINDS.has(rest[rest.length - 1].kind)) rest = rest.slice(0, -1)
      return rest
    })
  }, [])

  return [stack.length ? stack[stack.length - 1] : null, setModal, finish]
}
