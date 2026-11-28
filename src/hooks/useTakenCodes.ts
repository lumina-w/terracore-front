import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/lib/db'
import { useActiveFacility } from '@/context/facility-context'
import { scopedToFacility } from '@/features/facilities/facilitiesService'

/**
 * Every code a live record of the tenant holds for animals, crops, supplies or tools: all the
 * rows on this device that are not deleted, including the ones of other facilities.
 * The server keeps a code unique among the live records of the tenant, and a deleted
 * record frees its code, so it can be loaded again correctly. The list on screen
 * (filtered, scoped to the facility) would miss the codes of other facilities and
 * suggest one that is already taken.
 */
export function useTakenCodes(model: 'animals' | 'crops' | 'supplies' | 'tools'): string[] {
  const codes = useLiveQuery(
    async () =>
      (await db[model].toArray()).filter((r) => !r.deleted_at).map((r) => String(r.code ?? '')),
    [model],
  )
  return useMemo(() => codes ?? [], [codes])
}

/**
 * Every live supply on this device, other facilities included, as the name checks read it:
 * a supply name is unique within its facility, and Producción and Salud animal link a
 * supply by its name. `suppliers` are the Proveedor texts already used, offered as
 * suggestions while the plan has no Proveedores catalog.
 */
export function useSupplyNames(): {
  supplies: { nombre: string; facility: string | null }[]
  suppliers: string[]
} {
  const { facilityId } = useActiveFacility()
  const rows = useLiveQuery(
    async () => (await db.supplies.toArray()).filter((r) => !r.deleted_at),
    [],
  )
  return useMemo(() => {
    const live = rows ?? []
    const supplies = live.map((r) => ({
      nombre: String(r.name ?? ''),
      facility: r.facility ? String(r.facility) : null,
    }))
    const scoped = scopedToFacility(live, facilityId)
    const seen = new Map<string, string>()
    for (const r of scoped) {
      const name = String(r.supplier ?? '').trim()
      const key = name.toLowerCase()
      if (name && !seen.has(key)) seen.set(key, name)
    }
    const suppliers = [...seen.values()].sort((a, b) => a.localeCompare(b, 'es'))
    return { supplies, suppliers }
  }, [rows, facilityId])
}
