import type { CsvImportOutcome } from '@/components/shared/CsvImportModal'
import { useImportLocations } from '@/hooks/useImportLocations'
import { useToast } from '@/hooks/useToast'
import { syncAfterImport } from '@/lib/afterImport'
import { finishImportAnimation } from '@/lib/importAnimation'
import { logCsvImport } from '@/services/csvActivity'

/**
 * What an import service answers. The modules validated as a unit by the server
 * (animales, cultivos, salud) answer `VALIDATION_FAILED` with per-row field errors;
 * the ones imported row by row (insumos, herramientas, producción) answer how many
 * rows were created out of the total, with the refused ones in `errors`.
 */
export type CsvImportServiceResult =
  | {
      status: 'VALIDATION_FAILED'
      error_count: number
      error_rows: number[]
      errors: { row: number; fields: Record<string, string[]> }[]
    }
  | {
      status?: 'OK' | 'SUCCESS'
      created: number
      updated?: number
      total?: number
      errors?: unknown[]
      activity_logged?: boolean
    }

interface CsvImportFlow<T> {
  /** Module key of the activity log ("animales"). */
  module: string
  /** Success toast for one and for several rows: "animal importado" / "animales importados". */
  noun: { one: string; many: string }
  /** Sends the valid rows (stamping the facility first) and answers the service result. */
  run: (rows: T[]) => Promise<CsvImportServiceResult>
  /** Closes the import modal: the page's `finishModal`. */
  close: () => void
  /** Reloads what the page shows once the new rows are in Dexie. */
  refresh?: () => unknown
  /**
   * The Sede and Ubicación of the imported rows (stamped as `run` sends them): a place
   * the facility does not have yet is added to its catalog once the import went in.
   */
  places?: (rows: T[]) => { facility?: string | null; location?: string | null }[]
}

/**
 * The whole after-import flow of every module, for `CsvImportModal`'s `onImport`.
 * The server's per-row refusal goes back to the modal; otherwise the import
 * animation runs to the last row, the modal closes, the new rows are pulled into
 * Dexie, the page reloads, one toast states the row count and the activity entry
 * is written. A throw is left to the modal, which shows it in place.
 */
export function useCsvImport<T>({
  module,
  noun,
  run,
  close,
  refresh,
  places,
}: CsvImportFlow<T>): (rows: T[]) => Promise<CsvImportOutcome> {
  const showToast = useToast()
  const addLocations = useImportLocations()
  return async (rows) => {
    const result = await run(rows)
    if (result.status === 'VALIDATION_FAILED') {
      const { error_count, error_rows, errors } = result
      return { status: 'VALIDATION_FAILED', error_count, error_rows, errors }
    }
    if (places && result.created > 0) await addLocations(places(rows))
    await finishImportAnimation()
    close()
    await syncAfterImport()
    await refresh?.()
    const failed = result.errors?.length ?? 0
    if (failed > 0) {
      showToast(
        `${result.created} de ${result.total ?? result.created + failed} filas importadas · ${failed} con error`,
        result.created > 0 ? 'ok' : 'error',
      )
    } else {
      showToast(`${result.created} ${result.created === 1 ? noun.one : noun.many}`)
    }
    void logCsvImport(module, result)
    return { status: 'OK' }
  }
}
