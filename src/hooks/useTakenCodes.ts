import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/lib/db'

/**
 * Every code the tenant has used for animals, crops or supplies: all the rows on this
 * device, including the soft-deleted ones and the ones of other facilities.
 * The server keeps a code unique per tenant and a deleted record keeps
 * its code, so the suggestion for a new record has to count all of them. The
 * list on screen (filtered, scoped to the facility, without deleted rows)
 * would suggest a code that is already taken.
 */
export function useTakenCodes(model: 'animals' | 'crops' | 'supplies'): string[] {
  const codes = useLiveQuery(
    async () => (await db[model].toArray()).map((r) => String(r.code ?? '')),
    [model],
  )
  return useMemo(() => codes ?? [], [codes])
}
