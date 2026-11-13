import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/lib/db'
import { CsvImportModal, type CsvImportOutcome } from '@/components/shared/CsvImportModal'
import { syncAfterImport } from '@/lib/afterImport'
import {
  ANIMAL_RAZAS_BY_TIPO,
  ANIMAL_SALUDES_VIVO,
  ANIMAL_TIPOS,
  animalesTemplateRows,
  parseAnimalesCsv,
  type ImportFacility,
} from './animalesCsv'
import type { ImportResult } from './animalesService'
import { ANIMAL_CSV_COLS, animalImportSpecs } from './importSpecs'
import type { Animal } from './types'

export function AnimalesImportModal({
  existingIds,
  facilities,
  onCancel,
  onImport,
}: {
  existingIds: string[]
  facilities: ImportFacility[]
  onCancel: () => void
  onImport: (rows: Animal[]) => Promise<ImportResult>
}) {
  // The Madre column names the mother by its ID (code).
  const herd = useLiveQuery(
    async () =>
      (await db.animals.toArray())
        .filter((a) => !a.deleted_at)
        .map((a) => ({ id: a.id, code: String((a as { code?: string }).code ?? '') })),
    [],
  )
  const specs = useMemo(
    () =>
      animalImportSpecs(
        ANIMAL_TIPOS,
        ANIMAL_SALUDES_VIVO,
        ANIMAL_RAZAS_BY_TIPO,
        facilities.map((f) => f.name),
      ),
    [facilities],
  )

  return (
    <CsvImportModal<Animal>
      title="Importar animales desde CSV o Excel"
      subtitle={
        <span className="flex flex-col gap-2 pt-1">
          <span>Columnas requeridas: todas excepto Sede y Notas.</span>
          <span>
            Opcional: Sede (nombre exacto de una sede registrada; si dejas este campo vacío se usará
            la sede activa, pero si tienes más de una sede debes llenarlo) y Notas.
          </span>
        </span>
      }
      headers={ANIMAL_CSV_COLS}
      specs={specs}
      errorsFilename="animales-errores"
      parse={(text) => parseAnimalesCsv(text, { existingIds, facilities, mothers: herd ?? [] })}
      onCancel={onCancel}
      // The Sede column is checked against the local copy of the facilities: pull it
      // first, so a sede renamed or deleted elsewhere is not read stale.
      onOpen={() => void syncAfterImport()}
      template={{
        filename: 'plantilla_animales.csv',
        headers: ANIMAL_CSV_COLS,
        rows: animalesTemplateRows(facilities[0]?.name ?? ''),
      }}
      onImport={async (rows): Promise<CsvImportOutcome> => {
        const result = await onImport(rows)
        if (result.status === 'VALIDATION_FAILED') {
          return {
            status: 'VALIDATION_FAILED',
            error_count: result.error_count,
            error_rows: result.error_rows,
            errors: result.errors,
          }
        }
        return { status: 'OK' }
      }}
    />
  )
}
