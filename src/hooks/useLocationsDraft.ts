import { useMemo, useState } from 'react'
import { useLocations } from '@/hooks/useLocations'

const sameName = (a: string, b: string) =>
  a.trim().localeCompare(b.trim(), 'es', { sensitivity: 'base' }) === 0

/** One row of the draft list: a saved place (`id`) or one still to create. */
export interface DraftLocation {
  key: string
  id: string | null
  name: string
  /** The saved name, when it changed. */
  renamedFrom?: string
  removed: boolean
}

/**
 * The places of one facility edited as a draft (add, rename, delete), sent
 * together by `save` from the Ubicaciones tab of the facility's Gestionar modal.
 */
export function useLocationsDraft(facilityId: string) {
  const { locations, ensure, rename, remove } = useLocations(facilityId)
  const [added, setAdded] = useState<string[]>([])
  const [renamed, setRenamed] = useState<Record<string, string>>({})
  const [removed, setRemoved] = useState<Set<string>>(new Set())

  const rows = useMemo<DraftLocation[]>(
    () => [
      ...locations.map((l) => ({
        key: l.id,
        id: l.id,
        name: renamed[l.id] ?? l.name,
        renamedFrom: renamed[l.id] ? l.name : undefined,
        removed: removed.has(l.id),
      })),
      ...added.map((name) => ({ key: `new:${name}`, id: null, name, removed: false })),
    ],
    [locations, added, renamed, removed],
  )

  /** True when `name` is already taken by another live row of the draft. */
  const taken = (name: string, exceptKey?: string) =>
    rows.some((r) => !r.removed && r.key !== exceptKey && sameName(r.name, name))

  const add = (name: string) => {
    const trimmed = name.trim()
    if (!trimmed || taken(trimmed)) return false
    setAdded((a) => [...a, trimmed])
    return true
  }

  const renameRow = (row: DraftLocation, name: string) => {
    const trimmed = name.trim()
    if (!trimmed || taken(trimmed, row.key)) return false
    if (row.id === null) {
      setAdded((a) => a.map((n) => (n === row.name ? trimmed : n)))
      return true
    }
    const saved = locations.find((l) => l.id === row.id)?.name
    setRenamed((r) => {
      const next = { ...r }
      if (saved === trimmed) delete next[row.id!]
      else next[row.id!] = trimmed
      return next
    })
    return true
  }

  const toggleRemove = (row: DraftLocation) => {
    if (row.id === null) {
      setAdded((a) => a.filter((n) => n !== row.name))
      return
    }
    setRemoved((s) => {
      const next = new Set(s)
      if (next.has(row.id!)) next.delete(row.id!)
      else next.add(row.id!)
      return next
    })
  }

  const dirty = added.length > 0 || Object.keys(renamed).length > 0 || removed.size > 0

  const save = async () => {
    for (const id of removed) await remove(id)
    for (const [id, name] of Object.entries(renamed)) if (!removed.has(id)) await rename(id, name)
    for (const name of added) await ensure(facilityId, name)
    setAdded([])
    setRenamed({})
    setRemoved(new Set())
  }

  return { rows, taken, add, renameRow, toggleRemove, dirty, save }
}

export type LocationsDraft = ReturnType<typeof useLocationsDraft>
