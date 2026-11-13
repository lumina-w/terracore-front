import { useMemo } from 'react'
import { CsvImportModal } from '@/components/shared/CsvImportModal'
import { useTenantStatus } from '@/hooks/useTenantStatus'
import { syncAfterImport } from '@/lib/afterImport'
import type { Usuario } from '@/features/usuarios/types'
import { DEFAULT_UNITS, prodImportSpecs } from './importSpecs'
import {
  IMPORT_HEADERS,
  exampleRowsForOperation,
  importCol,
  parseProduccionCsv,
  productLabelsForOperation,
  type ImportFacility,
} from './produccionCsv'
import type { LoteProd } from './types'

/**
 * The CSV/Excel import of Producción on the shared `CsvImportModal`. The page
 * keeps what happens to the valid rows (stamp the facility, `importLotes`,
 * online or queued offline, toast); a throw from `onImport` is shown in the modal.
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
  onImport: (rows: LoteProd[]) => void | Promise<void>
}) {
  const operationType = useTenantStatus()?.operation_type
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
  const exampleSede = facilities[0]?.name ?? ''
  const templateRows = exampleRows.map((r) =>
    r.map((v, i) => (i === importCol('Sede') ? exampleSede : v)),
  )

  return (
    <CsvImportModal<LoteProd>
      title="Importar lotes desde CSV o Excel"
      subtitle={
        <>
          Columnas requeridas: Fecha, Producto, Cantidad, Unidad, Horas, Costo y PrecioVenta.
          Opcional: Responsable, Insumos, Sede (nombre exacto de una sede registrada; si dejas este
          campo vacío se usará la sede activa, pero si tienes más de una sede debes llenarlo) y
          Notas. El código del lote lo asigna el sistema.
        </>
      }
      headers={IMPORT_HEADERS}
      specs={specs}
      errorsFilename="produccion-errores"
      parse={(text) => parseProduccionCsv(text, users, facilities)}
      onImport={async (rows) => {
        await onImport(rows)
        return { status: 'OK' }
      }}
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
