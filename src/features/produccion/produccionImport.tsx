import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/lib/db'
import { CsvImportModal, type CsvImportOutcome } from '@/components/shared/CsvImportModal'
import { useTenantStatus } from '@/hooks/useTenantStatus'
import { syncAfterImport } from '@/lib/afterImport'
import type { Usuario } from '@/features/usuarios/types'
import {
  DEFAULT_UNITS,
  prodImportSpecs,
  prodSharedColumns,
} from '@/features/produccion/importSpecs'
import {
  IMPORT_HEADERS,
  exampleRowsForOperation,
  importCol,
  parseProduccionCsv,
  productLabelsForOperation,
  type ImportFacility,
} from '@/features/produccion/produccionCsv'
import type { LoteProd } from '@/features/produccion/types'
import { cropDisplayName, type Crop } from '@/features/cultivos/types'

/**
 * The CSV/Excel import of Producción on the shared `CsvImportModal`. What happens
 * to the valid rows is the page's `useCsvImport`.
 */
export function ProduccionImportModal({
  users,
  facilities,
  onCancel,
  onImport,
}: {
  users: Usuario[]
  facilities: ImportFacility[]
  onCancel: () => void
  onImport: (rows: LoteProd[]) => Promise<CsvImportOutcome>
}) {
  const operationType = useTenantStatus()?.operation_type
  // The origin columns name the animals and the crop, never by code.
  const origins = useLiveQuery(async () => {
    const live = <T extends { deleted_at?: string | null }>(rows: T[]) =>
      rows.filter((r) => !r.deleted_at)
    return {
      animals: live(await db.animals.toArray()).map((a) => {
        const r = a as { code?: string; name?: string; facility?: string | null }
        return {
          id: a.id,
          code: String(r.code ?? ''),
          name: String(r.name ?? ''),
          facility: r.facility ?? null,
        }
      }),
      crops: live(await db.crops.toArray()).map((c) => {
        const r = c as unknown as Record<string, unknown>
        return {
          id: String(r.id),
          code: String(r.code ?? ''),
          // A crop with no name of its own is called by its type, as on screen.
          name: cropDisplayName({
            name: String(r.name ?? ''),
            type: String(r.type ?? '') as Crop['type'],
          }),
          location: String(r.location ?? ''),
          facility: (r.facility as string | null) ?? null,
          closedAt: (r.closed_at as string | null) ?? null,
        }
      }),
    }
  }, [])
  const exampleRows = useMemo(() => exampleRowsForOperation(operationType), [operationType])
  const specs = useMemo(
    () =>
      prodImportSpecs(
        productLabelsForOperation(operationType),
        exampleRows,
        DEFAULT_UNITS,
        facilities.map((f) => f.name),
      ),
    [operationType, exampleRows, facilities],
  )
  const shared = useMemo(() => prodSharedColumns(facilities.map((f) => f.name)), [facilities])
  const exampleSede = facilities[0]?.name ?? ''
  const templateRows = exampleRows.map((r) =>
    r.map((v, i) => (i === importCol('Sede') ? exampleSede : v)),
  )

  return (
    <CsvImportModal<LoteProd>
      title="Importar lotes desde CSV o Excel"
      shared={shared}
      headers={IMPORT_HEADERS}
      specs={specs}
      errorsFilename="produccion-errores"
      parse={(text) => parseProduccionCsv(text, users, facilities, origins)}
      onImport={onImport}
      onCancel={onCancel}
      template={{
        filename: 'plantilla_produccion.csv',
        headers: IMPORT_HEADERS,
        rows: templateRows,
      }}
      // The Sede column is checked against the local copy of the facilities: pull
      // it first, so a sede renamed or deleted elsewhere is not read stale.
      onOpen={() => void syncAfterImport()}
    />
  )
}
