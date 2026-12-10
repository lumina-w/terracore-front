import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useActiveFacility } from '@/context/facility-context'
import { scopedToFacility } from '@/features/facilities/facilitiesService'
import {
  expenseFromBackend,
  expenseToBackend,
  paymentFromBackend,
  paymentLocalFields,
  paymentToBackend,
  saleFromBackend,
  saleToBackend,
  saleTotal,
  workLogFromBackend,
  workLogToBackend,
  workerFromBackend,
  workerToBackend,
} from '@/features/finance/moneyService'
import type {
  BackendExpense,
  BackendPayment,
  BackendSale,
  BackendWorkLog,
  BackendWorker,
  Expense,
  ExpenseDraft,
  Payment,
  PaymentDraft,
  Sale,
  SaleDraft,
  WorkLog,
  WorkLogDraft,
  Worker,
  WorkerDraft,
} from '@/features/finance/moneyTypes'
import { db } from '@/lib/db'
import { assertFacilityAllows } from '@/lib/facilityLock'
import { offlineMutation } from '@/lib/offlineMutation'
import { fetchWithAuth } from '@/services/auth'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { useWriteFacility } from '@/hooks/useWriteFacility'

const BASE = '/api/v1/finance'
const json = { 'Content-Type': 'application/json' }

type MoneyModel = 'workers' | 'sales' | 'expenses' | 'work_logs' | 'payments'

const PATHS: Record<MoneyModel, string> = {
  workers: 'workers',
  sales: 'sales',
  expenses: 'expenses',
  work_logs: 'work-logs',
  payments: 'payments',
}

/**
 * Create, update and delete of one money model, offline-first like the rest of
 * Finanzas (`usePurchases`): online it goes through REST, offline to the
 * outbox, and Dexie is what the screens read either way. `local` adds what
 * the server derives (a total, a direction) to the row while it waits to sync.
 */
function useMoneyWrites(model: MoneyModel, isOnline: boolean) {
  const path = `${BASE}/${PATHS[model]}`

  const create = async (payload: Record<string, unknown>, local: Record<string, unknown> = {}) => {
    const id = crypto.randomUUID()
    await offlineMutation({
      model,
      operation: 'create',
      record_id: id,
      payload: { ...payload, ...local, id, created_at: new Date().toISOString() },
      apiCall: () =>
        fetchWithAuth(`${path}/`, { method: 'POST', headers: json, body: JSON.stringify(payload) }),
      isOnline,
    })
  }

  const update = async (
    id: string,
    payload: Record<string, unknown>,
    local: Record<string, unknown> = {},
  ) => {
    await assertFacilityAllows(model, id, 'edit')
    await offlineMutation({
      model,
      operation: 'update',
      record_id: id,
      payload: { ...payload, ...local, id },
      apiCall: () =>
        fetchWithAuth(`${path}/${id}/`, {
          method: 'PATCH',
          headers: json,
          body: JSON.stringify(payload),
        }),
      isOnline,
    })
  }

  const remove = async (id: string) => {
    await assertFacilityAllows(model, id, 'delete')
    await offlineMutation({
      model,
      operation: 'delete',
      record_id: id,
      payload: { id, deleted_at: new Date().toISOString() },
      apiCall: () => fetchWithAuth(`${path}/${id}/`, { method: 'DELETE' }),
      isOnline,
    })
  }

  return { create, update, remove }
}

function useLiveRows(model: MoneyModel) {
  return useLiveQuery(
    () =>
      db
        .table<Record<string, unknown>>(model)
        .filter((r) => !r.deleted_at)
        .toArray(),
    [model],
  )
}

export function useWorkers() {
  const isOnline = useOnlineStatus()
  const { facilityId } = useActiveFacility()
  const resolveFacility = useWriteFacility()
  const rows = useLiveRows('workers')
  const writes = useMoneyWrites('workers', isOnline)

  const workers = useMemo<Worker[]>(
    () =>
      scopedToFacility((rows ?? []) as unknown as BackendWorker[], facilityId)
        .map(workerFromBackend)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [rows, facilityId],
  )

  return {
    workers,
    loading: rows === undefined,
    create: async (d: WorkerDraft) =>
      writes.create(workerToBackend({ ...d, facility: resolveFacility(d.facility ?? facilityId) })),
    update: (id: string, d: WorkerDraft) => writes.update(id, workerToBackend(d)),
    remove: writes.remove,
  }
}

export function useExpenses() {
  const isOnline = useOnlineStatus()
  const { facilityId } = useActiveFacility()
  const resolveFacility = useWriteFacility()
  const rows = useLiveRows('expenses')
  const writes = useMoneyWrites('expenses', isOnline)

  const expenses = useMemo<Expense[]>(
    () =>
      scopedToFacility((rows ?? []) as unknown as BackendExpense[], facilityId)
        .map(expenseFromBackend)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [rows, facilityId],
  )

  return {
    expenses,
    loading: rows === undefined,
    create: async (d: ExpenseDraft) =>
      writes.create(
        expenseToBackend({ ...d, facility: resolveFacility(d.facility ?? facilityId) }),
      ),
    update: (id: string, d: ExpenseDraft) => writes.update(id, expenseToBackend(d)),
    remove: writes.remove,
  }
}

export function useWorkLogs() {
  const isOnline = useOnlineStatus()
  const { facilityId } = useActiveFacility()
  const resolveFacility = useWriteFacility()
  const rows = useLiveRows('work_logs')
  const writes = useMoneyWrites('work_logs', isOnline)

  const workLogs = useMemo<WorkLog[]>(
    () =>
      scopedToFacility((rows ?? []) as unknown as BackendWorkLog[], facilityId)
        .map(workLogFromBackend)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [rows, facilityId],
  )

  return {
    workLogs,
    loading: rows === undefined,
    create: async (d: WorkLogDraft) =>
      writes.create(
        workLogToBackend({ ...d, facility: resolveFacility(d.facility ?? facilityId) }),
      ),
    update: (id: string, d: WorkLogDraft) => writes.update(id, workLogToBackend(d)),
    remove: writes.remove,
  }
}

export function useSales() {
  const isOnline = useOnlineStatus()
  const { facilityId } = useActiveFacility()
  const resolveFacility = useWriteFacility()
  const rows = useLiveRows('sales')
  const writes = useMoneyWrites('sales', isOnline)

  const sales = useMemo<Sale[]>(
    () =>
      scopedToFacility((rows ?? []) as unknown as BackendSale[], facilityId)
        .map(saleFromBackend)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [rows, facilityId],
  )
  // Every facility's sales: what a batch has left to sell counts all of them.
  const allSales = useMemo<Sale[]>(
    () => ((rows ?? []) as unknown as BackendSale[]).map(saleFromBackend),
    [rows],
  )

  const localTotal = (d: SaleDraft) => ({ total: String(saleTotal(d.quantity, d.unitPrice)) })

  return {
    sales,
    allSales,
    loading: rows === undefined,
    create: async (d: SaleDraft) =>
      writes.create(
        saleToBackend({ ...d, facility: resolveFacility(d.facility ?? facilityId) }),
        localTotal(d),
      ),
    update: (id: string, d: SaleDraft) => writes.update(id, saleToBackend(d), localTotal(d)),
    remove: writes.remove,
  }
}

/**
 * Every live payment of the tenant (not cut by facility: a record's balance
 * counts all its payments). `facilityOf` gives the facility of the record a
 * new payment settles, which the server copies onto it.
 */
export function usePayments() {
  const isOnline = useOnlineStatus()
  const rows = useLiveRows('payments')
  const writes = useMoneyWrites('payments', isOnline)

  const payments = useMemo<Payment[]>(
    () =>
      ((rows ?? []) as unknown as BackendPayment[])
        .map(paymentFromBackend)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [rows],
  )

  return {
    payments,
    loading: rows === undefined,
    create: (d: PaymentDraft, facility: string | null) =>
      writes.create(paymentToBackend(d), paymentLocalFields(d, facility)),
    remove: writes.remove,
  }
}
