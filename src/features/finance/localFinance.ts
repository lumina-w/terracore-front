import { fetchWithAuth } from '@/services/auth'
import { withFacility } from '@/features/facilities/facilitiesService'
import { STALE_HEADER, readCachedList } from '@/lib/apiCache'
import { ApiError, throwApiError } from '@/lib/apiError'
import {
  animalProfitability,
  cropProfitability,
  currentStatement,
  financeSummary,
  loteCosts,
  planToLevel,
  rangeStatement,
  readSnapshot,
} from '@/lib/localMetrics'
import { readStatusCache } from '@/lib/statusCache'
import type {
  AnimalProfitabilityResponse,
  BackendLoteCost,
  BackendStatement,
  CropProfitabilityResponse,
  FinancePlanLevel,
  FinanceSummary,
} from '@/features/finance/types'

/**
 * Where a figure on screen comes from:
 * - `server`: the API answered.
 * - `local`: there is no connection, so it was computed here from the data on
 *   this device (`lib/localMetrics.ts`), which includes what was done offline.
 *   It is recomputed by the server when the changes sync.
 * - `saved`: the last answer the server gave, for what cannot be derived here.
 */
export type FinanceSource = 'server' | 'local' | 'saved'

/** True when the response is the saved copy `fetchWithAuth` serves without a connection. */
function isStale(res: Response): boolean {
  return res.headers?.get?.(STALE_HEADER) != null
}

/** The plan level the device last knew, from the saved status or a saved summary. */
export function knownLevel(fallback?: FinancePlanLevel | null): FinancePlanLevel | null {
  const plan = readStatusCache<{ plan?: string }>()?.plan
  if (plan) return planToLevel(plan)
  return fallback ?? null
}

/** Every page of a list whose first answer is already in hand. */
async function allPages<T>(first: Response): Promise<T[]> {
  const data = await first.json()
  const all: T[] = Array.isArray(data) ? data : (data.results ?? [])
  let next: string | null = Array.isArray(data) ? null : (data.next ?? null)
  while (next) {
    let path = next
    try {
      const parsed = new URL(next)
      path = parsed.pathname + parsed.search
    } catch {
      /* already a path */
    }
    const res = await fetchWithAuth(path)
    if (!res.ok) break
    const page = await res.json()
    all.push(...((Array.isArray(page) ? page : (page.results ?? [])) as T[]))
    next = Array.isArray(page) ? null : (page.next ?? null)
  }
  return all
}

export async function loadSummary(
  facilityId: string | null,
  range?: { start: string; end: string },
): Promise<{ summary: FinanceSummary; source: FinanceSource }> {
  const path = range
    ? `/api/v1/finance/summary/?start=${range.start}&end=${range.end}`
    : '/api/v1/finance/summary/'
  let res: Response
  try {
    res = await fetchWithAuth(withFacility(path, facilityId))
  } catch (e) {
    // No connection and nothing saved for this screen: compute it here.
    const level = e instanceof TypeError ? knownLevel() : null
    if (!level) throw e
    return {
      summary: financeSummary(await readSnapshot(), level, facilityId, undefined, range),
      source: 'local',
    }
  }
  if (!res.ok) await throwApiError(res)
  const body = (await res.json()) as FinanceSummary
  if (!isStale(res)) return { summary: body, source: 'server' }
  const level = knownLevel(body.plan_level)
  if (!level) return { summary: body, source: 'saved' }
  return {
    summary: financeSummary(await readSnapshot(), level, facilityId, undefined, range),
    source: 'local',
  }
}

export async function loadLoteCosts(
  facilityId: string | null,
): Promise<{ rows: BackendLoteCost[]; source: FinanceSource }> {
  const url = withFacility('/api/v1/finance/batch-costs/', facilityId)
  let res: Response
  try {
    res = await fetchWithAuth(url)
  } catch (e) {
    if (!(e instanceof TypeError)) throw e
    return { rows: loteCosts(await readSnapshot(), facilityId), source: 'local' }
  }
  if (!res.ok) await throwApiError(res)
  if (!isStale(res)) return { rows: await allPages<BackendLoteCost>(res), source: 'server' }
  return { rows: loteCosts(await readSnapshot(), facilityId), source: 'local' }
}

/**
 * `GET /finance/animal-profitability/` (Profesional and above, `?facility=`). Without a
 * connection it is computed here from the animals and health records on this
 * device (`animalProfitability` in `lib/localMetrics.ts`).
 */
export async function loadAnimalProfitability(
  facilityId: string | null,
): Promise<{ data: AnimalProfitabilityResponse; source: FinanceSource }> {
  const url = withFacility('/api/v1/finance/animal-profitability/', facilityId)
  let res: Response
  try {
    res = await fetchWithAuth(url)
  } catch (e) {
    if (!(e instanceof TypeError)) throw e
    return { data: animalProfitability(await readSnapshot(), facilityId), source: 'local' }
  }
  if (!res.ok) await throwApiError(res)
  if (!isStale(res))
    return { data: (await res.json()) as AnimalProfitabilityResponse, source: 'server' }
  return { data: animalProfitability(await readSnapshot(), facilityId), source: 'local' }
}

/**
 * `GET /finance/crop-profitability/` (Profesional and above, `?facility=`). Without a
 * connection it is computed here from the crops, batches and supplies on this
 * device, with the same rules (`cropProfitability` in `lib/localMetrics.ts`).
 */
export async function loadCropProfitability(
  facilityId: string | null,
): Promise<{ data: CropProfitabilityResponse; source: FinanceSource }> {
  const url = withFacility('/api/v1/finance/crop-profitability/', facilityId)
  let res: Response
  try {
    res = await fetchWithAuth(url)
  } catch (e) {
    if (!(e instanceof TypeError)) throw e
    return { data: cropProfitability(await readSnapshot(), facilityId), source: 'local' }
  }
  if (!res.ok) await throwApiError(res)
  if (!isStale(res))
    return { data: (await res.json()) as CropProfitabilityResponse, source: 'server' }
  return { data: cropProfitability(await readSnapshot(), facilityId), source: 'local' }
}

/**
 * True for the 400 a backend from before the per-facility history answers to
 * `?facility=` on `statements/` and `statements/range/` ("El histórico de
 * statements es consolidado..."): it only has the consolidated history. Told
 * apart from the 400s of the current backend, which mean something else: an
 * unknown facility ("Sede no encontrada.") and the range's field errors
 * (`errors.start` / `errors.end`).
 */
function isConsolidatedOnlyRefusal(e: unknown): boolean {
  if (!(e instanceof ApiError) || e.status !== 400) return false
  const body = e.body as { detail?: unknown; errors?: unknown } | null
  return !body?.errors && typeof body?.detail === 'string' && /consolidado/i.test(body.detail)
}

/**
 * Runs a load of the history for the facility on screen. When the backend only
 * has the consolidated history (see `isConsolidatedOnlyRefusal`) it loads that
 * one instead and says so with `consolidatedOnly`, so the screen labels what it
 * shows as every facility instead of breaking the tab. With no facility there is
 * nothing to fall back from.
 */
async function withConsolidatedFallback<T>(
  facilityId: string | null,
  load: (facilityId: string | null) => Promise<T>,
): Promise<T & { consolidatedOnly: boolean }> {
  try {
    return { ...(await load(facilityId)), consolidatedOnly: false }
  } catch (e) {
    if (facilityId === null || !isConsolidatedOnlyRefusal(e)) throw e
    return { ...(await load(null)), consolidatedOnly: true }
  }
}

/**
 * `GET /finance/statements/range/?start=&end=`: the statement of any range up to
 * 366 days ending today, consolidated or of the facility on screen
 * (`?facility=`). Without a connection it is computed from Dexie with the same
 * rules and the same scope (`rangeStatement`), exact for the flows and
 * approximate for Semilla's supply expense and the equity.
 */
export function loadRangeStatement(
  start: string,
  end: string,
  facilityId: string | null,
): Promise<{ row: BackendStatement; source: FinanceSource; consolidatedOnly: boolean }> {
  return withConsolidatedFallback(facilityId, (scope) => rangeStatementOf(start, end, scope))
}

async function rangeStatementOf(
  start: string,
  end: string,
  facilityId: string | null,
): Promise<{ row: BackendStatement; source: FinanceSource }> {
  const url = withFacility(
    `/api/v1/finance/statements/range/?start=${start}&end=${end}`,
    facilityId,
  )
  const local = async (level: FinancePlanLevel | null) => {
    if (!level) throw new TypeError('Failed to fetch')
    return {
      row: rangeStatement(await readSnapshot(), level, start, end, facilityId),
      source: 'local' as const,
    }
  }
  let res: Response
  try {
    res = await fetchWithAuth(url)
  } catch (e) {
    if (!(e instanceof TypeError)) throw e
    return local(knownLevel())
  }
  if (!res.ok) await throwApiError(res)
  if (!isStale(res)) return { row: (await res.json()) as BackendStatement, source: 'server' }
  return local(knownLevel())
}

/**
 * `GET /finance/statements/`: the saved monthly history, consolidated or of the
 * facility on screen (`?facility=`). They are two lists the server never mixes,
 * and neither does this: the saved read is keyed by the url, facility included
 * (`lib/apiCache.ts`), so a facility never shows the saved consolidated history
 * nor the other way round, and this month is recomputed with that same scope.
 */
export function loadStatements(
  facilityId: string | null,
): Promise<{ rows: BackendStatement[]; source: FinanceSource; consolidatedOnly: boolean }> {
  return withConsolidatedFallback(facilityId, statementsOf)
}

async function statementsOf(facilityId: string | null): Promise<{
  rows: BackendStatement[]
  source: FinanceSource
}> {
  const url = withFacility('/api/v1/finance/statements/', facilityId)
  let res: Response
  try {
    res = await fetchWithAuth(url)
  } catch (e) {
    // Nothing saved for this history yet: this month is computed here.
    const level = e instanceof TypeError ? knownLevel() : null
    if (!level) throw e
    return {
      rows: [currentStatement(await readSnapshot(), level, facilityId, [])],
      source: 'local',
    }
  }
  if (!res.ok) await throwApiError(res)
  if (!isStale(res)) return { rows: await allPages<BackendStatement>(res), source: 'server' }
  const saved = (await readCachedList<BackendStatement>(url)) ?? []
  const level = knownLevel(saved[0]?.plan_level)
  if (!level) return { rows: saved, source: 'saved' }
  // The history of closed periods is the saved one; this month is recomputed
  // from the local data, so what was done offline is in it.
  const current = currentStatement(await readSnapshot(), level, facilityId, saved)
  const rows = [current, ...saved.filter((s) => s.id !== current.id)]
  rows.sort((a, b) => b.period_start.localeCompare(a.period_start))
  return { rows, source: 'local' }
}

export { ApiError }
