import { useCallback, useEffect, useState } from 'react'
import {
  createLoss, createPurchase, createSupplier,
  deleteLoss, deletePurchase, deleteSupplier,
  getLosses, getLoteCosts, getPurchases, getStatements, getSummary, getSuppliers,
  updateLoss, updatePurchase, updateSupplier,
} from '@/features/finance/financeService'
import type {
  FinanceSummary, LossDraft, LossRecord, LoteCost,
  Purchase, PurchaseDraft, Statement, Supplier, SupplierDraft,
} from '@/features/finance/types'

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

/**
 * Shared fetch/loading/error wiring. `load` must be a module-level service
 * function so the identity stays stable and the effect runs once per mount.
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

  useEffect(() => { refetch() }, [refetch])

  return { items, setItems, loading, error, refetch }
}

export function useFinanceSummary() {
  const [summary, setSummary] = useState<FinanceSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refetch = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setSummary(await getSummary())
    } catch (e) {
      setError(message(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { refetch() }, [refetch])

  return { summary, loading, error, refetch }
}

export function useFinanceStatements() {
  const { items, loading, error, refetch } = useList<Statement>(getStatements)
  return { statements: items, loading, error, refetch }
}

export function useLoteCosts() {
  const { items, loading, error, refetch } = useList<LoteCost>(getLoteCosts)
  return { loteCosts: items, loading, error, refetch }
}

export function useSuppliers() {
  const { items, setItems, loading, error, refetch } = useList<Supplier>(getSuppliers)

  const create = async (draft: SupplierDraft) => {
    const created = await createSupplier(draft)
    setItems(prev => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)))
  }

  const update = async (id: string, draft: SupplierDraft) => {
    const updated = await updateSupplier(id, draft)
    setItems(prev => prev.map(s => s.id === id ? updated : s))
  }

  const remove = async (id: string) => {
    await deleteSupplier(id)
    setItems(prev => prev.filter(s => s.id !== id))
  }

  return { suppliers: items, loading, error, refetch, create, update, remove }
}

export function usePurchases() {
  const { items, setItems, loading, error, refetch } = useList<Purchase>(getPurchases)

  const create = async (draft: PurchaseDraft) => {
    const created = await createPurchase(draft)
    setItems(prev => [created, ...prev])
  }

  const update = async (id: string, draft: PurchaseDraft) => {
    const updated = await updatePurchase(id, draft)
    setItems(prev => prev.map(p => p.id === id ? updated : p))
  }

  const remove = async (id: string) => {
    await deletePurchase(id)
    setItems(prev => prev.filter(p => p.id !== id))
  }

  return { purchases: items, loading, error, refetch, create, update, remove }
}

export function useLosses() {
  const { items, setItems, loading, error, refetch } = useList<LossRecord>(getLosses)

  const create = async (draft: LossDraft) => {
    const created = await createLoss(draft)
    setItems(prev => [created, ...prev])
  }

  const update = async (id: string, draft: LossDraft) => {
    const updated = await updateLoss(id, draft)
    setItems(prev => prev.map(l => l.id === id ? updated : l))
  }

  const remove = async (id: string) => {
    await deleteLoss(id)
    setItems(prev => prev.filter(l => l.id !== id))
  }

  return { losses: items, loading, error, refetch, create, update, remove }
}
