import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/lib/db'

export type Option = { value: string; label: string }

/** Batches and health events an expense or a work log can be linked to, from the local mirror. */
export function useExpenseLinks() {
  const batches = useLiveQuery(
    () => db.production_batches.filter((r) => !r.deleted_at).toArray(),
    [],
  )
  const events = useLiveQuery(() => db.vaccine_records.filter((r) => !r.deleted_at).toArray(), [])
  const animals = useLiveQuery(() => db.animals.toArray(), [])
  return useMemo(() => {
    const animalCode = new Map((animals ?? []).map((a) => [String(a.id), String(a.code ?? '')]))
    const batchOptions: Option[] = (batches ?? [])
      .map((b) => ({ value: String(b.id), label: String(b.batch_code ?? b.id) }))
      .sort((a, b) => a.label.localeCompare(b.label))
    const eventOptions: Option[] = (events ?? [])
      .map((e) => ({
        value: String(e.id),
        label: [
          String(e.applied_at ?? '').slice(0, 10),
          String(e.vaccine_name ?? e.event_type ?? 'Evento'),
          animalCode.get(String(e.animal)) ?? '',
        ]
          .filter(Boolean)
          .join(' · '),
      }))
      .sort((a, b) => b.label.localeCompare(a.label))
    return { batches: batchOptions, events: eventOptions }
  }, [batches, events, animals])
}
