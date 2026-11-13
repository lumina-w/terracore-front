// The parser lives next to the modal that uses it, like the other modules' imports.
/* eslint-disable react-refresh/only-export-components */
import { useMemo } from 'react'
import { CsvImportModal } from '@/components/shared/CsvImportModal'
import { headerIndex, matchesIdFormat, parseMoneyCell } from '@/components/shared/importCommon'
import { resolveFacilityIdCSV } from '@/features/animales/animalesService'
import type { Facility } from '@/features/facilities/types'
import { DECIMAL_LIMITS } from '@/features/produccion/numbers'
import { syncAfterImport } from '@/lib/afterImport'
import { parseCsvText, type CsvParseResult, type CsvPreviewRow } from '@/lib/csv'
import { TOOL_IMPORT_HEADERS, toolImportSpecs } from './importSpecs'
import type { Condicion, Herramienta } from './types'

export const TOOL_CONDICIONES: readonly Condicion[] = [
  'Bueno',
  'Regular',
  'En mantenimiento',
  'Fuera de servicio',
]

type ImportFacility = Pick<Facility, 'id' | 'name'> & { is_active?: boolean }

export interface ParseHerramientasOptions {
  /** IDs already in the system: a row repeating one cannot be imported. */
  existingIds?: string[]
  /** Facilities of the tenant, to resolve the Sede column by name. */
  facilities?: ImportFacility[]
}

/**
 * Checks an uploaded file row by row: every line comes back ok or with the reasons it
 * cannot be imported. `facility` of an ok row stays undefined when the Sede cell is
 * blank, so the page stamps the active facility, same as a manual create.
 */
export function parseHerramientasCsv(
  text: string,
  { existingIds = [], facilities = [] }: ParseHerramientasOptions = {},
): CsvParseResult<Herramienta> {
  const table = parseCsvText(text.replace(/^\uFEFF/, ''))
  if (table.length < 2) return { rows: [], errors: ['El archivo está vacío o sin datos.'] }

  const header = table[0]
  const cId = headerIndex(header, 'ID')
  const cNom = headerIndex(header, 'Nombre')
  const cCond = headerIndex(header, 'Condicion')
  const cMant = headerIndex(header, 'UltimoMantenimiento')
  const cCompra = headerIndex(header, 'CostoCompra')
  const cCostoMant = headerIndex(header, 'CostoMantenimiento')
  const cNot = headerIndex(header, 'Notas')
  const cSede = headerIndex(header, 'Sede')

  const errors: string[] = []
  if (cId < 0) errors.push("Falta columna 'ID'.")
  if (cNom < 0) errors.push("Falta columna 'Nombre'.")
  if (cCond < 0) errors.push("Falta columna 'Condicion'.")
  if (cMant < 0) errors.push("Falta columna 'UltimoMantenimiento'.")
  if (cCompra < 0) errors.push("Falta columna 'CostoCompra'.")
  if (cCostoMant < 0) errors.push("Falta columna 'CostoMantenimiento'.")

  const registeredSedes =
    facilities.length > 0
      ? `Sedes registradas: ${facilities.map((f) => f.name).join(', ')}`
      : 'No hay sedes registradas.'
  const hasSeveralSedes = facilities.filter((f) => f.is_active !== false).length > 1

  const cell = (r: string[], i: number) => (i >= 0 ? (r[i] || '').trim() : '')
  const seen = new Set(existingIds)
  const rows: CsvPreviewRow<Herramienta>[] = table.slice(1).map((r, i) => {
    const id = cell(r, cId)
    const nombre = cell(r, cNom)
    const rawCond = cell(r, cCond)
    const ultimoMantenimiento = cell(r, cMant)
    const rawCompra = cell(r, cCompra)
    const rawCostoMant = cell(r, cCostoMant)
    const notas = cell(r, cNot)
    const sedeRaw = cell(r, cSede)
    const facilityId = resolveFacilityIdCSV(sedeRaw, facilities)

    const rowErrors: string[] = []
    if (!id) rowErrors.push('Columna ID: vacío, requerido')
    else if (!matchesIdFormat(id, 'HER'))
      rowErrors.push(`ID "${id}" inválido: debe ser HER-NNN (ej: HER-001)`)
    else if (seen.has(id)) rowErrors.push('ID duplicado')
    if (!nombre) rowErrors.push('Columna Nombre: vacío, requerido')
    if (!rawCond) rowErrors.push('Columna Condicion: vacío, requerido')
    else if (!TOOL_CONDICIONES.includes(rawCond as Condicion))
      rowErrors.push(
        `Columna Condicion: "${rawCond}" no reconocido: esperado: ${TOOL_CONDICIONES.join(', ')}`,
      )
    if (!ultimoMantenimiento) rowErrors.push('Columna UltimoMantenimiento: vacío, requerido')
    const money = (label: string, raw: string): number | null => {
      const res = parseMoneyCell(raw, label)
      if ('error' in res) {
        rowErrors.push(res.error)
        return null
      }
      if (res.value > DECIMAL_LIMITS.money) {
        rowErrors.push(`Columna ${label}: "${raw}" supera el máximo permitido`)
        return null
      }
      return res.value
    }
    const purchaseCost = money('CostoCompra', rawCompra)
    const maintenanceCost = money('CostoMantenimiento', rawCostoMant)
    if (!sedeRaw && hasSeveralSedes)
      rowErrors.push('Columna Sede: vacía. Con más de una sede debes indicar la de la herramienta')
    if (sedeRaw && facilityId === null)
      rowErrors.push(`Columna Sede: "${sedeRaw}" no es una sede registrada. ${registeredSedes}`)

    const cells = [
      id,
      nombre,
      rawCond,
      ultimoMantenimiento,
      rawCompra,
      rawCostoMant,
      notas,
      sedeRaw || 'Sede activa',
    ]
    const line = i + 2
    if (rowErrors.length > 0) return { line, ok: false, error: rowErrors.join('; '), cells }
    seen.add(id)
    return {
      line,
      ok: true,
      error: '',
      cells,
      data: {
        _uuid: '',
        id,
        nombre,
        condicion: rawCond as Condicion,
        ultimoMantenimiento,
        purchase_cost: purchaseCost,
        maintenance_cost: maintenanceCost,
        notas,
        facility: sedeRaw ? (facilityId ?? undefined) : undefined,
      },
    }
  })
  return { rows, errors }
}

export function HerramientasImportModal({
  existingIds,
  facilities,
  onCancel,
  onImport,
}: {
  existingIds: string[]
  facilities: ImportFacility[]
  onCancel: () => void
  onImport: (rows: Herramienta[]) => Promise<void>
}) {
  const facilityNames = useMemo(() => facilities.map((f) => f.name), [facilities])
  const specs = useMemo(() => toolImportSpecs(TOOL_CONDICIONES, facilityNames), [facilityNames])
  const exampleSede = facilityNames[0] ?? ''

  return (
    <CsvImportModal<Herramienta>
      title="Importar herramientas desde CSV o Excel"
      subtitle={
        <span className="flex flex-col gap-2 pt-1">
          <span>Columnas requeridas: todas excepto Sede y Notas.</span>
          <span>
            Opcional: Sede (nombre exacto de una sede registrada; si dejas este campo vacío se usará
            la sede activa, pero si tienes más de una sede debes llenarlo) y Notas.
          </span>
        </span>
      }
      headers={TOOL_IMPORT_HEADERS}
      specs={specs}
      errorsFilename="herramientas-errores"
      parse={(text) => parseHerramientasCsv(text, { existingIds, facilities })}
      onCancel={onCancel}
      onImport={async (rows) => {
        await onImport(rows)
        return { status: 'OK' }
      }}
      template={{
        filename: 'plantilla_herramientas.csv',
        headers: TOOL_IMPORT_HEADERS,
        rows: [
          [
            'HER-016',
            'Tractor New Holland',
            'Bueno',
            '2026-04-01',
            '85000000',
            '350000',
            'Revisar el hidráulico',
            exampleSede,
          ],
          ['HER-017', 'Guadaña', 'Regular', '2026-03-15', '0', '0', '', exampleSede],
        ],
      }}
      // The Sede column is checked against the local copy of the facilities: pull it
      // first, so a facility renamed or deleted elsewhere is not read stale.
      onOpen={() => void syncAfterImport()}
    />
  )
}
