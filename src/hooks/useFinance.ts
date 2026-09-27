import { useCallback, useEffect, useState } from 'react'
import { useActiveFacility } from '@/context/facility-context'
import {
  createLoss,
  createPurchase,
  createSupplier,
  deleteLoss,
  deletePurchase,
  deleteSupplier,
  getLosses,
  getLoteCosts,
  getPurchases,
  getStatements,
  getSummary,
  getSuppliers,
  updateLoss,
  updatePurchase,
  updateSupplier,
} from '@/features/finance/financeService'
import type {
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

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

/**
 * Mirrors `?facility=` for the rows a write returns: with a facility active,
 * only its records belong in the list. The forms let the user file a record
 * under another facility, and it must not show up where the refetch would not.
 */
function inScope(record: { facility: string | null }, facilityId: string | null): boolean {
  return facilityId === null || record.facility === facilityId
}

/**
 * Shared fetch/loading/error wiring. `load` must keep a stable identity, so
 * pass a module-level service function or wrap it in `useCallback`: the effect
 * re-runs whenever it changes, which is what makes a facility switch refetch.
 */
function useList<T>(load: () => Promise<T[]>) {
  const [items, setItems] = useState<T[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refetch = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setItems(await load())
    } catch (e) {
      setError(message(e))
    } finally {
      setLoading(false)
    }
  }, [load])

  useEffect(() => {
    refetch()
  }, [refetch])

  return { items, setItems, loading, error, refetch }
}

export function useFinanceSummary() {
  const { facilityId } = useActiveFacility()
  const [summary, setSummary] = useState<FinanceSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refetch = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setSummary(await getSummary(facilityId))
    } catch (e) {
      setError(message(e))
    } finally {
      setLoading(false)
    }
  }, [facilityId])

  useEffect(() => {
    refetch()
  }, [refetch])

  return { summary, loading, error, refetch }
}

export function useFinanceStatements() {
  const { items, loading, error, refetch } = useList<Statement>(getStatements)
  return { statements: items, loading, error, refetch }
}

export function useLoteCosts() {
  const { facilityId } = useActiveFacility()
  const load = useCallback(() => getLoteCosts(facilityId), [facilityId])
  const { items, loading, error, refetch } = useList<LoteCost>(load)
  return { loteCosts: items, loading, error, refetch }
}

export function useSuppliers() {
  const { items, setItems, loading, error, refetch } = useList<Supplier>(getSuppliers)

  const create = async (draft: SupplierDraft) => {
    const created = await createSupplier(draft)
    setItems((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)))
  }

  const update = async (id: string, draft: SupplierDraft) => {
    const updated = await updateSupplier(id, draft)
    setItems((prev) => prev.map((s) => (s.id === id ? updated : s)))
  }

  const remove = async (id: string) => {
    await deleteSupplier(id)
    setItems((prev) => prev.filter((s) => s.id !== id))
  }

  return { suppliers: items, loading, error, refetch, create, update, remove }
}

export function usePurchases() {
  const { facilityId } = useActiveFacility()
  const load = useCallback(() => getPurchases(facilityId), [facilityId])
  const { items, setItems, loading, error, refetch } = useList<Purchase>(load)

  const create = async (draft: PurchaseDraft) => {
    // Born into the facility that is on screen. Without this the purchase lands
    // unassigned and disappears from the very list it was created in.
    const created = await createPurchase({ ...draft, facility: draft.facility ?? facilityId })
    setItems((prev) => (inScope(created, facilityId) ? [created, ...prev] : prev))
  }

  const update = async (id: string, draft: PurchaseDraft) => {
    const updated = await updatePurchase(id, draft)
    setItems((prev) =>
      inScope(updated, facilityId)
        ? prev.map((p) => (p.id === id ? updated : p))
        : prev.filter((p) => p.id !== id),
    )
  }

  const remove = async (id: string) => {
    await deletePurchase(id)
    setItems((prev) => prev.filter((p) => p.id !== id))
  }

  return { purchases: items, loading, error, refetch, create, update, remove }
}

export function useLosses() {
  const { facilityId } = useActiveFacility()
  const load = useCallback(() => getLosses(facilityId), [facilityId])
  const { items, setItems, loading, error, refetch } = useList<LossRecord>(load)

  const create = async (draft: LossDraft) => {
    const created = await createLoss({ ...draft, facility: draft.facility ?? facilityId })
    setItems((prev) => (inScope(created, facilityId) ? [created, ...prev] : prev))
  }

  const update = async (id: string, draft: LossDraft) => {
    const updated = await updateLoss(id, draft)
    setItems((prev) =>
      inScope(updated, facilityId)
        ? prev.map((l) => (l.id === id ? updated : l))
        : prev.filter((l) => l.id !== id),
    )
  }

  const remove = async (id: string) => {
    await deleteLoss(id)
    setItems((prev) => prev.filter((l) => l.id !== id))
  }

  return { losses: items, loading, error, refetch, create, update, remove }
}
