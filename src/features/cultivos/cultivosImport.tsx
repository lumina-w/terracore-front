import { useMemo } from 'react'
import { CsvImportModal, type CsvImportOutcome } from '@/components/shared/CsvImportModal'
import { syncAfterImport } from '@/lib/afterImport'
import {
  CSV_HEADERS,
  cropCsvTemplate,
  parseCropsCsv,
  type CropImportRow,
  type ParseCropsOptions,
} from '@/features/cultivos/cultivosCsv'
import { cropOwnSpecs, cropSharedColumns } from '@/features/cultivos/importSpecs'

/**
 * The CSV/Excel import of Cultivos on the shared `CsvImportModal`. What happens
 * to the valid rows is the page's `useCsvImport`.
 */
export function CultivosImportModal({
  existingCodes,
  facilities,
  onCancel,
  onImport,
}: {
  existingCodes: string[]
  facilities: NonNullable<ParseCropsOptions['facilities']>
  onCancel: () => void
  onImport: (rows: CropImportRow[]) => Promise<CsvImportOutcome>
}) {
  const facilityNames = useMemo(() => facilities.map((f) => f.name), [facilities])
  const specs = useMemo(() => cropOwnSpecs(), [])
  const shared = useMemo(() => cropSharedColumns(facilityNames), [facilityNames])
  const template = useMemo(() => cropCsvTemplate(facilityNames), [facilityNames])

  return (
    <CsvImportModal<CropImportRow>
      title="Importar cultivos desde CSV o Excel"
      subtitle="Los cultivos importados empiezan en curso."
      headers={CSV_HEADERS}
      specs={specs}
      shared={shared}
      template={template}
      errorsFilename="cultivos-errores"
      parse={(text) => parseCropsCsv(text, { existingCodes, facilities })}
      onImport={onImport}
      onCancel={onCancel}
      // The Sede column is checked against the local copy of the facilities: pull
      // it first, so a sede renamed or deleted elsewhere is not read stale.
      onOpen={() => void syncAfterImport()}
    />
  )
}
