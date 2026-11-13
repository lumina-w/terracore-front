// The parser and template live next to the modal that uses them, like the other modules' imports.
/* eslint-disable react-refresh/only-export-components */
import { useMemo } from 'react'
import { CsvImportModal } from '@/components/shared/CsvImportModal'
import { headerIndex, matchesIdFormat, parseMoneyCell } from '@/components/shared/importCommon'
import { resolveFacilityIdCSV } from '@/features/animales/animalesService'
import type { Facility } from '@/features/facilities/types'
import type { Insumo } from '@/features/insumos/types'
import { syncAfterImport } from '@/lib/afterImport'
import { parseCsvText, type CsvParseResult, type CsvPreviewRow } from '@/lib/csv'
import { parseQuantityText } from '@/lib/quantity'
import {
  INSUMO_CATEGORIAS,
  INSUMO_CSV_COLS,
  INSUMO_UNIDADES,
  insumoImportSpecs,
} from './importSpecs'

type ImportFacility = Pick<Facility, 'id' | 'name'> & { is_active?: boolean }

export interface ParseInsumosOptions {
  /** IDs already in the system: a row repeating one cannot be imported. */
  existingIds?: string[]
  facilities?: ImportFacility[]
  /** YYYY-MM-DD; defaults to the device's local date. */
  today?: string
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function isRealDate(iso: string): boolean {
  if (!DATE_RE.test(iso)) return false
  const [y, m, d] = iso.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d
}

function localToday(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const NOTE_MAX = 500

/**
 * Checks an Insumos file row by row. `data` of an ok row is the `Insumo` the page
 * imports; `facility` stays undefined for a blank Sede so the page stamps the active one.
 * Preview cells follow `INSUMO_CSV_COLS`.
 */
export function parseInsumosCsv(
  text: string,
  { existingIds = [], facilities = [], today = localToday() }: ParseInsumosOptions = {},
): CsvParseResult<Insumo> {
  const rows = parseCsvText(text.replace(/^\uFEFF/, ''))
  if (rows.length < 2) return { rows: [], errors: ['El archivo está vacío o sin datos.'] }

  const hdr = rows[0]
  const cId = headerIndex(hdr, 'ID')
  const cNom = headerIndex(hdr, 'Nombre')
  const cCat = headerIndex(hdr, 'Categoria')
  const cCant = headerIndex(hdr, 'Cantidad')
  const cUni = headerIndex(hdr, 'Unidad')
  const cMin = headerIndex(hdr, 'Minimo')
  const cProv = headerIndex(hdr, 'Proveedor')
  const cFecha = headerIndex(hdr, 'UltimaCompra')
  const cCosto = headerIndex(hdr, 'CostoUnitario')
  const cNota = headerIndex(hdr, 'Notas', 'Nota')
  const cSede = headerIndex(hdr, 'Sede')

  const errors: string[] = []
  if (cId < 0) errors.push("Falta columna 'ID'.")
  if (cNom < 0) errors.push("Falta columna 'Nombre'.")
  if (cCat < 0) errors.push("Falta columna 'Categoria'.")
  if (cCant < 0) errors.push("Falta columna 'Cantidad'.")
  if (cUni < 0) errors.push("Falta columna 'Unidad'.")
  if (cMin < 0) errors.push("Falta columna 'Minimo'.")
  if (cProv < 0) errors.push("Falta columna 'Proveedor'.")
  if (cFecha < 0) errors.push("Falta columna 'UltimaCompra'.")
  if (cCosto < 0) errors.push("Falta columna 'CostoUnitario'.")

  const cell = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '')
  const categorias = INSUMO_CATEGORIAS as readonly string[]
  const registeredSedes =
    facilities.length > 0
      ? `Sedes registradas: ${facilities.map((f) => f.name).join(', ')}`
      : 'No hay sedes registradas.'
  const hasSeveralSedes = facilities.filter((f) => f.is_active !== false).length > 1
  const seen = new Set(existingIds)
  const out: CsvPreviewRow<Insumo>[] = []

  rows.slice(1).forEach((r, i) => {
    const id = cell(r, cId)
    const nombre = cell(r, cNom)
    const categoria = cell(r, cCat)
    const rawCant = cell(r, cCant)
    const rawUni = cell(r, cUni)
    const rawMin = cell(r, cMin)
    const proveedor = cell(r, cProv)
    const ultimaCompra = cell(r, cFecha)
    const rawCosto = cell(r, cCosto)
    const nota = cell(r, cNota)
    const sedeRaw = cell(r, cSede)
    const facilityId = resolveFacilityIdCSV(sedeRaw, facilities)
    const unidad = INSUMO_UNIDADES.find((u) => u.toLowerCase() === rawUni.toLowerCase())
    const cantidad = parseQuantityText(rawCant)
    const minimo = parseQuantityText(rawMin)
    const costo = parseMoneyCell(rawCosto, 'CostoUnitario')

    const rowErrors: string[] = []
    if (id && !matchesIdFormat(id, 'INS'))
      rowErrors.push(`ID "${id}" inválido: debe ser INS-NNN (ej: INS-001) o dejarse en blanco`)
    if (id && seen.has(id)) rowErrors.push(`ID "${id}" ya existe o está duplicado`)
    if (!nombre) rowErrors.push('Columna Nombre: vacío, requerido')
    if (!categoria) rowErrors.push('Columna Categoria: vacío, requerido')
    else if (!categorias.includes(categoria))
      rowErrors.push(`Categoría "${categoria}" no reconocida: esperado: ${categorias.join(', ')}`)
    if (!rawCant) rowErrors.push('Columna Cantidad: vacío, requerido')
    else if (cantidad === null)
      rowErrors.push(`Columna Cantidad: "${rawCant}" debe ser un número con máximo 3 decimales`)
    if (!rawUni) rowErrors.push('Columna Unidad: vacío, requerido')
    else if (!unidad)
      rowErrors.push(
        `Columna Unidad: "${rawUni}" no reconocida: esperado: ${INSUMO_UNIDADES.join(', ')}`,
      )
    if (!rawMin) rowErrors.push('Columna Minimo: vacío, requerido')
    else if (minimo === null)
      rowErrors.push(`Columna Minimo: "${rawMin}" debe ser un número con máximo 3 decimales`)
    if (!proveedor) rowErrors.push('Columna Proveedor: vacío, requerido')
    if (!ultimaCompra) rowErrors.push('Columna UltimaCompra: vacío, requerido')
    else if (!isRealDate(ultimaCompra))
      rowErrors.push(`Columna UltimaCompra: "${ultimaCompra}" debe ser YYYY-MM-DD`)
    else if (ultimaCompra > today)
      rowErrors.push(`UltimaCompra "${ultimaCompra}" es fecha futura: debe ser hoy o anterior`)
    if ('error' in costo) rowErrors.push(costo.error)
    if (nota.length > NOTE_MAX) rowErrors.push(`Columna Notas: máximo ${NOTE_MAX} caracteres`)
    if (!sedeRaw && hasSeveralSedes)
      rowErrors.push('Columna Sede: vacía. Con más de una sede debes indicar la del insumo')
    if (sedeRaw && facilityId === null)
      rowErrors.push(`Columna Sede: "${sedeRaw}" no es una sede registrada. ${registeredSedes}`)

    const ok = rowErrors.length === 0
    if (ok && id) seen.add(id)
    const sedeName = facilities.find((f) => f.id === facilityId)?.name ?? sedeRaw
    out.push({
      line: i + 2,
      ok,
      error: rowErrors.join('; '),
      cells: [
        id,
        nombre,
        categoria,
        rawCant,
        unidad ?? rawUni,
        rawMin,
        proveedor,
        ultimaCompra,
        rawCosto,
        nota,
        sedeName,
      ],
      data: ok
        ? {
            _uuid: '',
            id,
            nombre,
            categoria: categoria as Insumo['categoria'],
            cantidad: cantidad ?? 0,
            minimo: minimo ?? 0,
            unidad: unidad ?? rawUni,
            proveedor,
            ultimaCompra,
            unit_cost: 'value' in costo ? costo.value : null,
            nota: nota || null,
            // Undefined for a blank Sede: the page fills in the active facility,
            // same as a manual create (see importInsumos in insumosService.ts).
            facility: facilityId ?? undefined,
          }
        : undefined,
    })
  })

  return { rows: out, errors }
}

export const INSUMO_CSV_TEMPLATE_FILENAME = 'plantilla_insumos.csv'

export function insumoCsvTemplate(facilityNames: string[]) {
  return {
    filename: INSUMO_CSV_TEMPLATE_FILENAME,
    headers: INSUMO_CSV_COLS,
    rows: [
      [
        'INS-001',
        'Concentrado lechero 18%',
        'Forraje',
        '1500',
        'kg',
        '500',
        'Solla',
        '2025-01-15',
        '15000',
        'Proveedor de confianza',
        facilityNames[0] ?? '',
      ],
    ],
  }
}

export function InsumosImportModal({
  existingIds,
  facilities,
  onCancel,
  onImport,
}: {
  existingIds: string[]
  facilities: ImportFacility[]
  onCancel: () => void
  onImport: (rows: Insumo[]) => Promise<void>
}) {
  const facilityNames = useMemo(() => facilities.map((f) => f.name), [facilities])
  const specs = useMemo(() => insumoImportSpecs(INSUMO_CATEGORIAS, facilityNames), [facilityNames])
  return (
    <CsvImportModal<Insumo>
      title="Importar insumos desde CSV o Excel"
      subtitle={
        <>
          <span className="block">Columnas requeridas: todas excepto ID, Notas y Sede.</span>
          <span className="block">
            Opcional: ID (vacío lo genera el sistema), Notas y Sede (nombre exacto de una sede
            registrada; si dejas este campo vacío se usará la sede activa, pero si tienes más de una
            sede debes llenarlo).
          </span>
        </>
      }
      headers={INSUMO_CSV_COLS}
      specs={specs}
      errorsFilename="insumos-errores"
      parse={(text) => parseInsumosCsv(text, { existingIds, facilities })}
      onImport={async (rows) => {
        await onImport(rows)
        return { status: 'OK' }
      }}
      onCancel={onCancel}
      template={insumoCsvTemplate(facilityNames)}
      // The Sede column is checked against the local copy of the facilities: pull it
      // first, so a facility renamed or deleted elsewhere is not read stale.
      onOpen={() => void syncAfterImport()}
    />
  )
}
