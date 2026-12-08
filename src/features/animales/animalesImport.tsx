import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/lib/db'
import { useActiveFacility } from '@/context/facility-context'
import { scopedToFacility } from '@/features/facilities/facilitiesService'
import { CsvImportModal, type CsvImportOutcome } from '@/components/shared/CsvImportModal'
import { syncAfterImport } from '@/lib/afterImport'
import {
  ANIMAL_RAZAS_BY_TIPO,
  ANIMAL_SALUDES_VIVO,
  ANIMAL_TIPOS,
  animalesTemplateRows,
  parseAnimalesCsv,
  type ImportFacility,
} from '@/features/animales/animalesCsv'
import {
  ANIMAL_CSV_COLS,
  animalOwnSpecs,
  animalSharedColumns,
} from '@/features/animales/importSpecs'
import type { Animal } from '@/features/animales/types'

export function AnimalesImportModal({
  existingIds,
  facilities,
  onCancel,
  onImport,
}: {
  existingIds: string[]
  facilities: ImportFacility[]
  onCancel: () => void
  onImport: (rows: Animal[]) => Promise<CsvImportOutcome>
}) {
  const { facilityId } = useActiveFacility()
  // The Madre column names the mother by its ID (code).
  const herd = useLiveQuery(
    async () =>
      scopedToFacility(
        (await db.animals.toArray()).filter((a) => !a.deleted_at),
        facilityId,
      ).map((a) => {
        const row = a as {
          code?: string
          sex?: string
          gender?: string
          birth_date?: string
          type?: string
        }
        const sex = row.sex ?? row.gender
        return {
          id: a.id,
          code: String(row.code ?? ''),
          nombre: String((a as { name?: string }).name ?? ''),
          sexo: sex === 'hembra' ? 'Hembra' : sex === 'macho' ? 'Macho' : undefined,
          nacimiento: row.birth_date ?? undefined,
          tipo: row.type ?? undefined,
        }
      }),
    [facilityId],
  )
  const facilityNames = useMemo(() => facilities.map((f) => f.name), [facilities])
  const specs = useMemo(
    () => animalOwnSpecs(ANIMAL_TIPOS, ANIMAL_SALUDES_VIVO, ANIMAL_RAZAS_BY_TIPO),
    [],
  )
  const shared = useMemo(() => animalSharedColumns(facilityNames), [facilityNames])

  return (
    <CsvImportModal<Animal>
      title="Importar animales desde CSV o Excel"
      headers={ANIMAL_CSV_COLS}
      specs={specs}
      shared={shared}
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
      onImport={onImport}
    />
  )
}
