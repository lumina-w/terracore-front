import { db, type SyncModelKey } from '@/lib/db'
import { offlineMutation, isNetworkError } from '@/lib/offlineMutation'
import { batchConsumption, setEffect, vaccineDiscount } from '@/lib/localEffects'

/**
 * Offline path of the CSV imports. The `/import/` endpoints need the server, but
 * the rows were already validated by the CSV parser of the page (required
 * columns, formats, codes that repeat or already exist), so offline each one is
 * saved like a manual create: a row in Dexie and an entry of the outbox, which
 * `/sync/` validates again with the server's own rules when the connection
 * returns (a refusal lands in the rejections tray).
 *
 * `isOffline()` is what the callers ask first; `isNetworkError` covers the
 * connection that drops during the request.
 */
export function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false
}

export { isNetworkError }

type ImportProgress = (done: number, total: number) => void
let reportProgress: ImportProgress | null = null

/**
 * Runs an import with `report` receiving the rows saved so far. Only the offline path
 * can count rows: online the whole file goes in one request the server validates as a
 * unit, so there is nothing true to report until it answers. One import runs at a time
 * (the import modal is modal), so a module-level reporter is enough and the module
 * services need no extra parameter.
 */
export async function withImportProgress<T>(
  report: ImportProgress,
  run: () => Promise<T>,
): Promise<T> {
  reportProgress = report
  try {
    return await run()
  } finally {
    reportProgress = null
  }
}

/** Saves every payload as a pending creation of `model`. Returns the new ids. */
export async function queueImportedRows(
  model: SyncModelKey,
  payloads: Record<string, unknown>[],
): Promise<string[]> {
  const ids: string[] = []
  reportProgress?.(0, payloads.length)
  for (const payload of payloads) {
    // A caller that links rows to each other (a calf to its mother) brings the ids.
    const id = typeof payload.id === 'string' ? payload.id : crypto.randomUUID()
    await offlineMutation({
      model,
      operation: 'create',
      record_id: id,
      payload: { ...payload, id },
      apiCall: () => Promise.reject(new TypeError('offline')),
      isOnline: false,
    })
    // `/sync/` consumes or discounts supplies when it creates these records, an
    // imported row included: mirror it like a manual one (`lib/localEffects.ts`).
    if (model === 'production_batches') {
      await setEffect(model, id, 'create', await batchConsumption(payload.supplies_used))
    } else if (model === 'vaccine_records') {
      // Only `supply_used`: an imported history carries `skip_dose_discount`, so
      // the server leaves its dose alone, like the online import does.
      await setEffect(
        model,
        id,
        'create',
        await vaccineDiscount(payload.supply_used, payload.quantity_used, -1),
      )
    }
    ids.push(id)
    reportProgress?.(ids.length, payloads.length)
  }
  return ids
}

/** Message shown when an import was saved on this device and will sync later. */
export function offlineImportMessage(count: number, noun: string, nounPlural: string): string {
  return `${count} ${count === 1 ? noun : nounPlural} guardado${count === 1 ? '' : 's'} en este dispositivo. Se sincronizarán al volver la conexión.`
}

/** True when a table has nothing, used by callers that seed defaults. */
export async function isEmptyTable(model: SyncModelKey): Promise<boolean> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (await (db[model] as any).count()) === 0
}

/**
 * Runs the import against the server and, when there is no connection (or it
 * drops during the request), saves the rows on this device instead.
 */
export async function importWithFallback<T>(
  online: () => Promise<T>,
  offline: () => Promise<T>,
): Promise<T> {
  if (isOffline()) return offline()
  try {
    return await online()
  } catch (e) {
    if (isNetworkError(e)) return offline()
    throw e
  }
}
