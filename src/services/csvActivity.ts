import { fetchWithAuth } from '@/services/auth'

type ImportCounts = { created?: number; updated?: number }

export async function logCsvActivity(
  action: 'exportacion' | 'importacion',
  module: string,
  rowCount = 0,
  counts: ImportCounts = {},
): Promise<void> {
  const body: Record<string, unknown> = { action, module, row_count: rowCount }
  // Only an import has created/updated; the backend sums them when `row_count`
  // is missing and writes them in the entry's metadata.
  if (action === 'importacion') {
    if (typeof counts.created === 'number') body.created = counts.created
    if (typeof counts.updated === 'number') body.updated = counts.updated
  }
  try {
    await fetchWithAuth('/api/v1/notifications/log-csv/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    /* activity logging is non-critical, ignore failures */
  }
}

/**
 * Modules whose `/import/` endpoint writes the activity entry itself (animales,
 * cultivos, vacunas). The answer says so with `activity_logged: true`; calling
 * `log-csv` as well would leave a second entry for the same import.
 */
const LOGGED_BY_BACKEND = new Set(['animales', 'cultivos', 'salud'])

/**
 * Registers a finished CSV import from the client, once. The server already did
 * it when the response says `activity_logged: true`, so nothing is sent. The
 * rest (insumos, herramientas, producción, imported row by row or through the
 * outbox) are registered here with how many rows were created and updated.
 *
 * When the answer is missing (the import was queued offline, so there is no
 * response to read) a module the backend logs on its own is left alone: the
 * `/sync/` push groups those rows into one entry, and logging here as well is
 * the duplicate this exists to avoid.
 */
export async function logCsvImport(
  module: string,
  result: (ImportCounts & { activity_logged?: boolean }) | null | undefined,
): Promise<void> {
  if (result?.activity_logged === true) return
  if (result == null && LOGGED_BY_BACKEND.has(module)) return
  const created = result?.created ?? 0
  const updated = result?.updated ?? 0
  if (created + updated === 0) return
  await logCsvActivity('importacion', module, created + updated, { created, updated })
}
