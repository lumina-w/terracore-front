import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/lib/db'

export interface LostInvestment {
  purchase: number
  health: number
  total: number
}

/** The cost of an animal's health records still on file (deleted ones excluded). */
export async function healthCostOf(animalId: string | undefined): Promise<number> {
  if (!animalId) return 0
  const rows = await db.vaccine_records.where('animal').equals(animalId).toArray()
  return rows
    .filter((r) => !r.deleted_at)
    .reduce((sum, r) => sum + (Number(r.treatment_cost) || 0), 0)
}

/**
 * What was put into an animal that died and will not come back: its purchase
 * price plus the cost of its health records (vacunas y tratamientos). Both are
 * already expenses in the P&L of their own month; this only adds them up so the
 * death shows what it cost. Read from the local copy, so it works offline.
 */
export function useLostInvestment(
  animalId: string | undefined,
  purchasePrice: number | null | undefined,
): LostInvestment {
  const health = useLiveQuery(() => healthCostOf(animalId), [animalId]) ?? 0
  const purchase = Number(purchasePrice) || 0
  return { purchase, health, total: purchase + health }
}
