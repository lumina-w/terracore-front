import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/lib/db'

export const LOCATION_MODULES = [
  { key: 'animals', label: 'Animales', icon: 'paw-print' },
  { key: 'crops', label: 'Cultivos', icon: 'sprout' },
  { key: 'supplies', label: 'Insumos', icon: 'package' },
  { key: 'batches', label: 'Lotes', icon: 'boxes' },
] as const
type ModuleKey = (typeof LOCATION_MODULES)[number]['key']
export type LocationUsage = Record<ModuleKey, number>
const NO_USAGE: LocationUsage = { animals: 0, crops: 0, supplies: 0, batches: 0 }

const usageKey = (name: string) => name.trim().toLocaleLowerCase('es')

/**
 * How many live records of one facility are in each of its places, keyed by the
 * lowercased name: the server matches a place case-insensitively too
 * (`rename_location`). An animal given de baja no longer occupies its place.
 */
export function useLocationUsage(facilityId: string): Map<string, LocationUsage> {
  const usage = useLiveQuery(async () => {
    const map = new Map<string, LocationUsage>()
    const count = (rows: Record<string, unknown>[], key: ModuleKey) => {
      for (const r of rows) {
        if (typeof r.location !== 'string' || !r.location.trim()) continue
        const k = usageKey(r.location)
        const entry = map.get(k) ?? { ...NO_USAGE }
        entry[key] += 1
        map.set(k, entry)
      }
    }
    const live = <T extends { facility?: unknown; deleted_at?: unknown }>(r: T) =>
      r.facility === facilityId && !r.deleted_at
    count(await db.animals.filter((r) => live(r) && !r.exit_reason).toArray(), 'animals')
    count(await db.crops.filter(live).toArray(), 'crops')
    count(await db.supplies.filter(live).toArray(), 'supplies')
    count(await db.production_batches.filter(live).toArray(), 'batches')
    return map
  }, [facilityId])
  return usage ?? new Map()
}

export const usageOf = (usage: Map<string, LocationUsage>, name: string) =>
  usage.get(usageKey(name)) ?? NO_USAGE
export const totalOf = (u: LocationUsage) => u.animals + u.crops + u.supplies + u.batches
