import { useLocations } from '@/hooks/useLocations'

/** A place name as `ensure` compares it: no case or accents. */
const placeKey = (name: string) => name.trim().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/**
 * The Ubicación of an import, as the form's "+ Agregar ubicación" does it: a place the
 * row's facility does not have yet is added to its catalog before the rows are sent
 * (`ensure` skips the ones it has), so an import leaves the catalog as a manual create does.
 */
export function useImportLocations() {
  const { ensure } = useLocations()
  return async (rows: readonly { facility?: string | null; location?: string | null }[]) => {
    const done = new Set<string>()
    for (const { facility, location } of rows) {
      const name = location?.trim()
      if (!facility || !name) continue
      const key = `${facility}/${placeKey(name)}`
      if (done.has(key)) continue
      done.add(key)
      await ensure(facility, name)
    }
  }
}
