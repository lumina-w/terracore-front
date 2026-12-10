import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { assertFacilityAllows } from '@/lib/facilityLock'
import { useLiveQuery } from 'dexie-react-hooks'
import { useActiveFacility } from '@/context/facility-context'
import { useWriteFacility } from '@/hooks/useWriteFacility'
import { ApiError } from '@/lib/apiError'
import { db } from '@/lib/db'
import { offlineMutation } from '@/lib/offlineMutation'
import { fetchWithAuth } from '@/services/auth'
import { scopedToFacility } from '@/features/facilities/facilitiesService'
import {
  loteCostFromBackend,
  lossFromBackend,
  lossToBackend,
  purchaseFromBackend,
  purchaseItemsTotal,
  purchaseToBackend,
  statementFromBackend,
  supplierFromBackend,
  supplierToBackend,
} from '@/features/finance/financeService'
import {
  loadAnimalProfitability,
  loadCropProfitability,
  loadLoteCosts,
  loadRangeStatement,
  loadStatements,
  loadSummary,
  type FinanceSource,
} from '@/features/finance/localFinance'
import type {
  AnimalProfitabilityResponse,
  BackendLossRecord,
  BackendPurchase,
  BackendSupplier,
  CropProfitabilityResponse,
  FinanceSummary,
  LossDraft,
  LossRecord,
  LoteCost,
  Purchase,
  PurchaseDraft,
  Statement,
  Supplier,
  SupplierDraft,
} from '@/features/finance/types'
import {
  animalProfitability,
  cropProfitability,
  currentStatement,
  rangeStatement,
  financeSummary,
  loteCosts,
  readSnapshot,
} from '@/lib/localMetrics'
import type { LocalSnapshot } from '@/lib/localMetrics'
import { knownLevel } from '@/features/finance/localFinance'
import { useDataSynced } from '@/hooks/useDataSynced'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

/**
 * Shared fetch/loading/error wiring of the figures the server computes (summary,
 * history, profitability). They load again when the facility changes, and when
 * the server accepted changes made offline (`useDataSynced`): that is what turns
 * the figure computed on this device back into the server's.
 */
function useComputed<T>(load: () => Promise<{ data: T; source: FinanceSource }>) {
  const [state, setState] = useState<{
    data: T | null
    loadRef: (() => Promise<{ data: T; source: FinanceSource }>) | null
  }>({ data: null, loadRef: null })
  const [source, setSource] = useState<FinanceSource>('server')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [errorStatus, setErrorStatus] = useState<number | null>(null)
  const reqIdRef = useRef(0)

  const refetch = useCallback(async () => {
    const reqId = ++reqIdRef.current
    setLoading(true)
    setError(null)
    setErrorStatus(null)
    try {
      const result = await load()
      if (reqId !== reqIdRef.current) return
      setState({ data: result.data, loadRef: load })
      setSource(result.source)
    } catch (e) {
      if (reqId !== reqIdRef.current) return
      setError(message(e))
      setErrorStatus(e instanceof ApiError ? e.status : null)
    } finally {
      if (reqId === reqIdRef.current) setLoading(false)
    }
  }, [load])

  useEffect(() => {
    void refetch()
  }, [refetch])
  useDataSynced(() => {
    void refetch()
  })

  // Changes waiting to sync: what a figure computed here already counts.
  const pending = useLiveQuery(
    async () => (await db.outbox.count()) + (await db.pending_actions.count()),
    [],
    0,
  )
  const freshData = state.loadRef === load ? state.data : null
  const isPending = loading || (state.data !== null && freshData === null && !error)
  return {
    data: freshData,
    source,
    loading: isPending,
    error,
    errorStatus,
    refetch,
    hasPending: (pending ?? 0) > 0,
  }
}

/**
 * Without a connection the figures are recomputed from Dexie every time a row
 * changes, so what the user just did offline shows at once (the server's own
 * figure, loaded earlier, does not know about it). Online, the server's answer
 * rules and is loaded again when the changes sync.
 */
function useOfflineSnapshot(): LocalSnapshot | undefined {
  const online = useOnlineStatus()
  const snapshot = useLiveQuery(() => readSnapshot(), [])
  return online ? undefined : snapshot
}

/** The summary of the current month, or of `range` (both days inclusive) when given. */
export function useFinanceSummary(range?: { start: string; end: string }) {
  const { facilityId } = useActiveFacility()
  const offline = useOfflineSnapshot()
  const start = range?.start
  const end = range?.end
  const load = useCallback(async () => {
    const r = await loadSummary(facilityId, start && end ? { start, end } : undefined)
    return { data: r.summary, source: r.source }
  }, [facilityId, start, end])
  const { data, source, ...rest } = useComputed<FinanceSummary>(load)
  const level = knownLevel(data?.plan_level)
  if (offline && level) {
    return {
      summary: financeSummary(
        offline,
        level,
        facilityId,
        undefined,
        start && end ? { start, end } : undefined,
      ),
      source: 'local' as FinanceSource,
      ...rest,
      loading: false,
      error: null,
    }
  }
  return { summary: data, source, ...rest }
}

/**
 * What a hook of the history loaded, with the facility it was asked for
 * (`null` is the consolidated history). The tag is what keeps the two apart on
 * screen: while the load for the facility now active has not answered, what was
 * loaded for another scope is not shown under it.
 */
interface ScopedHistory<T> {
  scope: string | null
  value: T
  /** The backend only has the consolidated history: `value` is that one. */
  consolidatedOnly: boolean
}

/** The part of `data` that belongs to the facility on screen, and whether it is still to come. */
function forScope<T>(
  data: ScopedHistory<T> | null,
  facilityId: string | null,
  failed: boolean,
): { loaded: ScopedHistory<T> | null; pending: boolean } {
  const loaded = data && data.scope === facilityId ? data : null
  return { loaded, pending: data !== null && loaded === null && !failed }
}

/**
 * The saved monthly history: the consolidated one, or the one of the facility
 * picked in the header (`?facility=`). It loads again when the facility changes.
 * `consolidatedOnly` says the backend could not scope it (one from before the
 * per-facility history), so the rows are the consolidated ones.
 */
export function useFinanceStatements() {
  const { facilityId } = useActiveFacility()
  const offline = useOfflineSnapshot()
  const load = useCallback(async () => {
    const r = await loadStatements(facilityId)
    const data: ScopedHistory<Statement[]> = {
      scope: facilityId,
      value: r.rows.map(statementFromBackend),
      consolidatedOnly: r.consolidatedOnly,
    }
    return { data, source: r.source }
  }, [facilityId])
  const { data, source, ...rest } = useComputed<ScopedHistory<Statement[]>>(load)
  const { loaded, pending } = forScope(data, facilityId, rest.error !== null)
  const consolidatedOnly = loaded?.consolidatedOnly ?? false
  const level = knownLevel(loaded?.value[0]?.planLevel)
  if (offline && level) {
    // The closed periods are the ones last loaded; this month is recomputed.
    const current = statementFromBackend(
      currentStatement(offline, level, consolidatedOnly ? null : facilityId, []),
    )
    const rows = [
      current,
      ...(loaded?.value ?? []).filter((s) => s.periodStart !== current.periodStart),
    ].sort((a, b) => b.periodStart.localeCompare(a.periodStart))
    return {
      statements: rows,
      source: 'local' as FinanceSource,
      ...rest,
      loading: false,
      error: null,
      errorStatus: null,
      consolidatedOnly,
    }
  }
  return {
    statements: loaded?.value ?? [],
    source,
    ...rest,
    loading: rest.loading || pending,
    consolidatedOnly,
  }
}

/**
 * The statement of a date range (Histórico's Semana, 3 meses, 6 meses and Rango),
 * consolidated or of the facility picked in the header, like the monthly list.
 * `null` start/end loads nothing. Online the server computes it; offline it is
 * recomputed from Dexie every time a row changes, with the same scope.
 */
export function useRangeStatement(start: string | null, end: string | null) {
  const { facilityId } = useActiveFacility()
  const offline = useOfflineSnapshot()
  const [fieldErrors, setFieldErrors] = useState<{ start?: string; end?: string } | null>(null)
  const load = useCallback(async () => {
    setFieldErrors(null)
    const nothing: ScopedHistory<Statement | null> = {
      scope: facilityId,
      value: null,
      consolidatedOnly: false,
    }
    if (!start || !end) return { data: nothing, source: 'server' as FinanceSource }
    try {
      const r = await loadRangeStatement(start, end, facilityId)
      const data: ScopedHistory<Statement | null> = {
        scope: facilityId,
        value: statementFromBackend(r.row),
        consolidatedOnly: r.consolidatedOnly,
      }
      return { data, source: r.source }
    } catch (e) {
      // 400 with `errors.start` / `errors.end`: shown under the date pickers.
      if (e instanceof ApiError && e.status === 400) setFieldErrors(rangeFieldErrors(e.body))
      throw e
    }
  }, [start, end, facilityId])
  const { data, source, ...rest } = useComputed<ScopedHistory<Statement | null>>(load)
  const { loaded, pending } = forScope(data, facilityId, rest.error !== null)
  const consolidatedOnly = loaded?.consolidatedOnly ?? false
  const level = knownLevel(loaded?.value?.planLevel)
  if (offline && level && start && end) {
    return {
      statement: statementFromBackend(
        rangeStatement(offline, level, start, end, consolidatedOnly ? null : facilityId),
      ) as Statement | null,
      source: 'local' as FinanceSource,
      ...rest,
      loading: false,
      error: null,
      errorStatus: null,
      fieldErrors: null,
      consolidatedOnly,
    }
  }
  return {
    statement: loaded?.value ?? null,
    source,
    ...rest,
    loading: rest.loading || pending,
    fieldErrors,
    consolidatedOnly,
  }
}

/** `errors.start` / `errors.end` of a 400 from `statements/range/`, the first message of each. */
export function rangeFieldErrors(body: unknown): { start?: string; end?: string } | null {
  const errors = (body as { errors?: Record<string, unknown> } | null)?.errors
  if (!errors || typeof errors !== 'object') return null
  const first = (v: unknown) =>
    (Array.isArray(v) ? v : [v]).find((m): m is string => typeof m === 'string')
  const out = { start: first(errors.start), end: first(errors.end) }
  return out.start || out.end ? out : null
}

export function useLoteCosts() {
  const { facilityId } = useActiveFacility()
  const offline = useOfflineSnapshot()
  const load = useCallback(async () => {
    const r = await loadLoteCosts(facilityId)
    return { data: r.rows.map(loteCostFromBackend) as LoteCost[], source: r.source }
  }, [facilityId])
  const { data, source, ...rest } = useComputed<LoteCost[]>(load)
  if (offline) {
    return {
      loteCosts: loteCosts(offline, facilityId).map(loteCostFromBackend),
      source: 'local' as FinanceSource,
      ...rest,
      loading: false,
      error: null,
    }
  }
  return { loteCosts: data ?? [], source, ...rest }
}

export function useAnimalProfitability() {
  const { facilityId } = useActiveFacility()
  const offline = useOfflineSnapshot()
  const load = useCallback(async () => {
    const r = await loadAnimalProfitability(facilityId)
    return { data: r.data, source: r.source }
  }, [facilityId])
  const { data, source, ...rest } = useComputed<AnimalProfitabilityResponse>(load)
  if (offline) {
    return {
      profitability: animalProfitability(offline, facilityId),
      source: 'local' as FinanceSource,
      ...rest,
      loading: false,
      error: null,
    }
  }
  return { profitability: data, source, ...rest }
}

export function useCropProfitability() {
  const { facilityId } = useActiveFacility()
  const offline = useOfflineSnapshot()
  const load = useCallback(async () => {
    const r = await loadCropProfitability(facilityId)
    return { data: r.data, source: r.source }
  }, [facilityId])
  const { data, source, ...rest } = useComputed<CropProfitabilityResponse>(load)
  if (offline) {
    return {
      profitability: cropProfitability(offline, facilityId),
      source: 'local' as FinanceSource,
      ...rest,
      loading: false,
      error: null,
    }
  }
  return { profitability: data, source, ...rest }
}

// ── Records of the synced models: Dexie, offline-first ──────────────────────

const BASE = '/api/v1/finance'
const json = { 'Content-Type': 'application/json' }

export function useSuppliers() {
  const isOnline = useOnlineStatus()
  const rows = useLiveQuery(() => db.suppliers.filter((r) => !r.deleted_at).toArray(), [])

  const suppliers = useMemo<Supplier[]>(
    () =>
      (rows ?? [])
        .map((r) => supplierFromBackend(r as unknown as BackendSupplier))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [rows],
  )

  const create = async (draft: SupplierDraft) => {
    const id = crypto.randomUUID()
    const payload = supplierToBackend(draft)
    await offlineMutation({
      model: 'suppliers',
      operation: 'create',
      record_id: id,
      payload: { ...payload, id },
      apiCall: () =>
        fetchWithAuth(`${BASE}/suppliers/`, {
          method: 'POST',
          headers: json,
          body: JSON.stringify(payload),
        }),
      isOnline,
    })
  }

  const update = async (id: string, draft: SupplierDraft) => {
    const payload = supplierToBackend(draft)
    await offlineMutation({
      model: 'suppliers',
      operation: 'update',
      record_id: id,
      payload: { ...payload, id },
      apiCall: () =>
        fetchWithAuth(`${BASE}/suppliers/${id}/`, {
          method: 'PATCH',
          headers: json,
          body: JSON.stringify(payload),
        }),
      isOnline,
    })
  }

  const remove = async (id: string) => {
    await offlineMutation({
      model: 'suppliers',
      operation: 'delete',
      record_id: id,
      payload: { id, deleted_at: new Date().toISOString() },
      apiCall: () => fetchWithAuth(`${BASE}/suppliers/${id}/`, { method: 'DELETE' }),
      isOnline,
    })
  }

  return {
    suppliers,
    loading: rows === undefined,
    error: null as string | null,
    refetch: async () => {},
    create,
    update,
    remove,
  }
}

export function usePurchases() {
  const isOnline = useOnlineStatus()
  const { facilityId } = useActiveFacility()
  const resolveFacility = useWriteFacility()
  const rows = useLiveQuery(() => db.purchases.filter((r) => !r.deleted_at).toArray(), [])
  const supplierRows = useLiveQuery(() => db.suppliers.toArray(), [])

  const purchases = useMemo<Purchase[]>(() => {
    const names = new Map((supplierRows ?? []).map((s) => [String(s.id), String(s.name ?? '')]))
    return scopedToFacility((rows ?? []) as unknown as BackendPurchase[], facilityId)
      .map((r) =>
        purchaseFromBackend({
          ...r,
          supplier_name: r.supplier_name || names.get(r.supplier) || '',
        }),
      )
      .sort((a, b) => b.date.localeCompare(a.date))
  }, [rows, supplierRows, facilityId])

  // Born into the facility that is on screen. Without it the purchase lands
  // unassigned and disappears from the very list it was created in.
  const create = async (draft: PurchaseDraft) => {
    const id = crypto.randomUUID()
    const payload = purchaseToBackend({
      ...draft,
      facility: resolveFacility(draft.facility ?? facilityId),
    })
    await offlineMutation({
      model: 'purchases',
      operation: 'create',
      record_id: id,
      payload: { ...payload, id, items: withLineIds(payload), ...localTotals(draft) },
      apiCall: () =>
        fetchWithAuth(`${BASE}/purchases/`, {
          method: 'POST',
          headers: json,
          body: JSON.stringify(payload),
        }),
      isOnline,
    })
  }

  /**
   * PUT, not PATCH: the serializer replaces the whole item list, and a PATCH
   * without `items` would leave the previous lines untouched while the rest of
   * the purchase changed. Offline the queued entry carries the whole purchase too.
   */
  const update = async (id: string, draft: PurchaseDraft) => {
    await assertFacilityAllows('purchases', id, 'edit')
    const payload = purchaseToBackend(draft)
    await offlineMutation({
      model: 'purchases',
      operation: 'update',
      record_id: id,
      payload: { ...payload, id, items: withLineIds(payload), ...localTotals(draft) },
      apiCall: () =>
        fetchWithAuth(`${BASE}/purchases/${id}/`, {
          method: 'PUT',
          headers: json,
          body: JSON.stringify(payload),
        }),
      isOnline,
    })
  }

  const remove = async (id: string) => {
    await assertFacilityAllows('purchases', id, 'delete')
    await offlineMutation({
      model: 'purchases',
      operation: 'delete',
      record_id: id,
      payload: { id, deleted_at: new Date().toISOString() },
      apiCall: () => fetchWithAuth(`${BASE}/purchases/${id}/`, { method: 'DELETE' }),
      isOnline,
    })
  }

  return {
    purchases,
    loading: rows === undefined,
    error: null as string | null,
    refetch: async () => {},
    create,
    update,
    remove,
  }
}

/**
 * Each line of a purchase saved on this device carries its own id: the server
 * keeps the one the client generated, so the next pull does not change the
 * lines under the user. The REST body (`payload`) is sent without them.
 */
function withLineIds(payload: Record<string, unknown>): Record<string, unknown>[] {
  return ((payload.items as Record<string, unknown>[]) ?? []).map((i) => ({
    ...i,
    id: crypto.randomUUID(),
  }))
}

/** The totals the server derives, kept on the local row so the list shows them until it syncs. */
function localTotals(draft: PurchaseDraft): Record<string, unknown> {
  return {
    total_amount: String(purchaseItemsTotal(draft.items.map((i) => ({ ...i, subtotal: 0 })))),
  }
}

export function useLosses() {
  const isOnline = useOnlineStatus()
  const { facilityId } = useActiveFacility()
  const resolveFacility = useWriteFacility()
  const rows = useLiveQuery(() => db.losses.filter((r) => !r.deleted_at).toArray(), [])

  const losses = useMemo<LossRecord[]>(
    () =>
      scopedToFacility((rows ?? []) as unknown as BackendLossRecord[], facilityId)
        .map(lossFromBackend)
        .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)),
    [rows, facilityId],
  )

  const create = async (draft: LossDraft) => {
    const id = crypto.randomUUID()
    const payload = lossToBackend({
      ...draft,
      facility: resolveFacility(draft.facility ?? facilityId),
    })
    await offlineMutation({
      model: 'losses',
      operation: 'create',
      record_id: id,
      payload: { ...payload, id, created_at: new Date().toISOString() },
      apiCall: () =>
        fetchWithAuth(`${BASE}/losses/`, {
          method: 'POST',
          headers: json,
          body: JSON.stringify(payload),
        }),
      isOnline,
    })
  }

  const update = async (id: string, draft: LossDraft) => {
    await assertFacilityAllows('losses', id, 'edit')
    const payload = lossToBackend(draft)
    await offlineMutation({
      model: 'losses',
      operation: 'update',
      record_id: id,
      payload: { ...payload, id },
      apiCall: () =>
        fetchWithAuth(`${BASE}/losses/${id}/`, {
          method: 'PATCH',
          headers: json,
          body: JSON.stringify(payload),
        }),
      isOnline,
    })
  }

  const remove = async (id: string) => {
    await assertFacilityAllows('losses', id, 'delete')
    await offlineMutation({
      model: 'losses',
      operation: 'delete',
      record_id: id,
      payload: { id, deleted_at: new Date().toISOString() },
      apiCall: () => fetchWithAuth(`${BASE}/losses/${id}/`, { method: 'DELETE' }),
      isOnline,
    })
  }

  return {
    losses,
    loading: rows === undefined,
    error: null as string | null,
    refetch: async () => {},
    create,
    update,
    remove,
  }
}
