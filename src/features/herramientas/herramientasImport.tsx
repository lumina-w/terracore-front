// The parser lives next to the modal that uses it, like the other modules' imports.
/* eslint-disable react-refresh/only-export-components */
import { useMemo } from 'react'
import { CsvImportModal, type CsvImportOutcome } from '@/components/shared/CsvImportModal'
import {
  checkFacilityCell,
  checkIdCell,
  checkNotesCell,
  headerIndex,
  parseMoneyCell,
  type ImportFacility,
} from '@/components/shared/importCommon'
import { DECIMAL_LIMITS } from '@/features/produccion/numbers'
import { syncAfterImport } from '@/lib/afterImport'
import { parseCsvText, type CsvParseResult, type CsvPreviewRow } from '@/lib/csv'
import {
  TOOL_IMPORT_HEADERS,
  TOOL_SALE_HEADERS,
  TOOL_NAME_MAX,
  TOOL_NOTES_MAX,
  toolOwnSpecs,
  toolSharedColumns,
} from '@/features/herramientas/importSpecs'
import type { Condicion, Herramienta } from '@/features/herramientas/types'

export const TOOL_CONDICIONES: readonly Condicion[] = [
  'Bueno',
  'Regular',
  'En mantenimiento',
  'Fuera de servicio',
]

export interface ParseHerramientasOptions {
  /** IDs already in the system: a row repeating one cannot be imported. */
  existingIds?: string[]
  /** Facilities of the tenant, to resolve the Sede column by name. */
  facilities?: ImportFacility[]
  /** YYYY-MM-DD; defaults to the device's local date. */
  today?: string
}

const isRealDate = (iso: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false
  const [y, m, d] = iso.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d
}

const localToday = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * Checks an uploaded file row by row: every line comes back ok or with the reasons it
 * cannot be imported. `facility` of an ok row stays undefined when the Sede cell is
 * blank, so the page stamps the active facility, same as a manual create.
 */
export function parseHerramientasCsv(
  text: string,
  { existingIds = [], facilities = [], today = localToday() }: ParseHerramientasOptions = {},
): CsvParseResult<Herramienta> {
  const table = parseCsvText(text.replace(/^\uFEFF/, ''))
  if (table.length < 2) return { rows: [], errors: ['El archivo está vacío o sin datos.'] }

  const header = table[0]
  const cId = headerIndex(header, 'Identificador único', 'ID')
  const cNom = headerIndex(header, 'Nombre de la herramienta', 'Nombre')
  const cCond = headerIndex(header, 'Condición de la herramienta', 'Condición')
  const cMant = headerIndex(
    header,
    'Fecha del último mantenimiento',
    'Último mantenimiento',
    'Último mant.',
  )
  const cCompra = headerIndex(header, 'Costo de compra', 'Costo compra')
  const cCostoMant = headerIndex(
    header,
    'Costo del último mantenimiento',
    'Costo mantenimiento',
    'Costo mant.',
  )
  const cNot = headerIndex(header, 'Notas de la herramienta', 'Notas')
  const cSede = headerIndex(header, 'Sede')
  const cExitReason = headerIndex(header, 'Motivo de salida', 'Motivo salida')
  const cExitDate = headerIndex(header, 'Fecha de salida', 'Fecha salida')
  const cSaleValue = headerIndex(header, 'Valor de venta', 'Valor venta')
  const cExitNote = headerIndex(header, 'Nota de salida', 'Nota salida')

  const errors: string[] = []
  if (cId < 0) errors.push("Falta columna 'Identificador único'.")
  if (cNom < 0) errors.push("Falta columna 'Nombre de la herramienta'.")
  if (cCond < 0) errors.push("Falta columna 'Condición de la herramienta'.")
  if (cMant < 0) errors.push("Falta columna 'Fecha del último mantenimiento'.")
  if (cCompra < 0) errors.push("Falta columna 'Costo de compra'.")
  if (cCostoMant < 0) errors.push("Falta columna 'Costo del último mantenimiento'.")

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
    const rawExitReason = cell(r, cExitReason)
    const exitDate = cell(r, cExitDate)
    const rawSaleValue = cell(r, cSaleValue)
    const exitNote = cell(r, cExitNote)
    const sede = checkFacilityCell(sedeRaw, facilities, 'la de la herramienta')
    const condicion = TOOL_CONDICIONES.find((c) => c.toLowerCase() === rawCond.toLowerCase())
    const exitReason = rawExitReason
      ? ({ venta: 'venta', baja: 'baja', otro: 'otro' } as const)[rawExitReason.toLowerCase()]
      : null

    const rowErrors: string[] = []
    const idError = checkIdCell(id, { prefixes: ['HER'], seen })
    if (idError) rowErrors.push(idError)
    if (!nombre) rowErrors.push('Columna Nombre de la herramienta: vacío, requerido')
    else if (nombre.length > TOOL_NAME_MAX)
      rowErrors.push(
        `Columna Nombre de la herramienta: máximo ${TOOL_NAME_MAX} caracteres (${nombre.length})`,
      )
    if (!rawCond) rowErrors.push('Columna Condición de la herramienta: vacío, requerido')
    else if (!condicion)
      rowErrors.push(
        `Columna Condición de la herramienta: "${rawCond}" no reconocido: esperado: ${TOOL_CONDICIONES.join(', ')}`,
      )
    if (!ultimoMantenimiento)
      rowErrors.push('Columna Fecha del último mantenimiento: vacío, requerido')
    else if (!isRealDate(ultimoMantenimiento))
      rowErrors.push(
        `Columna Fecha del último mantenimiento: "${ultimoMantenimiento}" debe ser YYYY-MM-DD`,
      )
    else if (ultimoMantenimiento > today)
      rowErrors.push(
        `Columna Fecha del último mantenimiento: "${ultimoMantenimiento}" es fecha futura: debe ser hoy o anterior`,
      )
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
    const purchaseCost = money('Costo de compra', rawCompra)
    const maintenanceCost = money('Costo del último mantenimiento', rawCostoMant)
    const saleValue = rawSaleValue ? money('Valor de venta', rawSaleValue) : null
    if (rawExitReason && !exitReason)
      rowErrors.push('Columna Motivo salida: use Venta, Baja u Otro')
    if (exitReason && !exitDate)
      rowErrors.push('Columna Fecha salida: vacío, requerido cuando hay salida')
    else if (exitDate && (!isRealDate(exitDate) || exitDate > today))
      rowErrors.push('Columna Fecha salida: debe ser YYYY-MM-DD y no puede ser futura')
    if (!exitReason && (exitDate || rawSaleValue || exitNote))
      rowErrors.push('Columna Motivo salida: requerido cuando hay datos de salida')
    if (exitReason === 'venta' && saleValue == null)
      rowErrors.push('Columna Valor venta: vacío, requerido para una venta')
    if (exitReason && exitReason !== 'venta' && saleValue != null)
      rowErrors.push('Columna Valor venta: solo corresponde a una venta')
    const exitNoteError = checkNotesCell(exitNote, TOOL_NOTES_MAX)
    if (exitNoteError) rowErrors.push(`Columna Nota salida: ${exitNoteError}`)
    const notesError = checkNotesCell(notas, TOOL_NOTES_MAX, 'Notas de la herramienta')
    if (notesError) rowErrors.push(notesError)
    if (sede.error) rowErrors.push(sede.error)

    const cells = [
      id,
      nombre,
      condicion ?? rawCond,
      ultimoMantenimiento,
      rawCompra,
      rawCostoMant,
      sede.label,
      notas,
      rawExitReason,
      exitDate,
      rawSaleValue,
      exitNote,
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
        condicion: condicion as Condicion,
        ultimoMantenimiento,
        purchase_cost: purchaseCost,
        maintenance_cost: maintenanceCost,
        notas,
        facility: sede.id,
        motivoSalida: exitReason,
        fechaSalida: exitDate || null,
        valorVenta: saleValue,
        notaSalida: exitNote,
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
  onImport: (rows: Herramienta[]) => Promise<CsvImportOutcome>
}) {
  const facilityNames = useMemo(() => facilities.map((f) => f.name), [facilities])
  const specs = useMemo(() => toolOwnSpecs(TOOL_CONDICIONES), [])
  const shared = useMemo(() => toolSharedColumns(facilityNames), [facilityNames])
  const exampleSede = facilityNames[0] ?? ''

  return (
    <CsvImportModal<Herramienta>
      title="Importar herramientas desde CSV o Excel"
      headers={[...TOOL_IMPORT_HEADERS, ...TOOL_SALE_HEADERS]}
      specs={specs}
      shared={shared}
      errorsFilename="herramientas-errores"
      parse={(text) => parseHerramientasCsv(text, { existingIds, facilities })}
      onCancel={onCancel}
      onImport={onImport}
      template={{
        filename: 'plantilla_herramientas.csv',
        headers: [...TOOL_IMPORT_HEADERS, ...TOOL_SALE_HEADERS],
        rows: [
          [
            'HER-016',
            'Tractor New Holland',
            'Bueno',
            '2026-04-01',
            '85000000',
            '350000',
            exampleSede,
            'Revisar el hidráulico',
            'Venta',
            '2026-04-10',
            '90000000',
            'Venta a finca vecina',
          ],
        ],
      }}
      // The Sede column is checked against the local copy of the facilities: pull it
      // first, so a facility renamed or deleted elsewhere is not read stale.
      onOpen={() => void syncAfterImport()}
    />
  )
}
