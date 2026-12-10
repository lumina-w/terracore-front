// The parser and template live next to the modal that uses them, like the other modules' imports.
/* eslint-disable react-refresh/only-export-components */
import { useMemo } from 'react'
import { CsvImportModal, type CsvImportOutcome } from '@/components/shared/CsvImportModal'
import {
  checkFacilityCell,
  checkIdCell,
  checkLocationCell,
  checkNotesCell,
  commaDecimal,
  headerIndex,
  parseCommaDecimal,
  parseMoneyCell,
  type ImportFacility,
} from '@/components/shared/importCommon'
import type { Insumo } from '@/features/insumos/types'
import { syncAfterImport } from '@/lib/afterImport'
import { parseCsvText, type CsvParseResult, type CsvPreviewRow } from '@/lib/csv'
import {
  INSUMO_CATEGORIAS,
  INSUMO_CONTENT_UNITS,
  INSUMO_CSV_COLS,
  INSUMO_NAME_MAX,
  INSUMO_NOTES_MAX,
  INSUMO_SUPPLIER_MAX,
  INSUMO_TIPO_PREFIX,
  INSUMO_UNIDADES,
  insumoOwnSpecs,
  insumoPrefixOf,
  insumoSharedColumns,
} from '@/features/insumos/importSpecs'

export interface ParseInsumosOptions {
  /** IDs already in the system: a row repeating one cannot be imported. */
  existingIds?: string[]
  facilities?: ImportFacility[]
  /** Supplies already registered: a name repeated in the same facility is refused. */
  existingSupplies?: readonly { nombre: string; facility?: string | null }[]
  /**
   * Names of the active suppliers of Finanzas when the plan has the catalog: the Proveedor
   * must be one of them. Undefined below Profesional, where Proveedor is free text.
   */
  suppliers?: readonly string[]
  /** YYYY-MM-DD; defaults to the device's local date. */
  today?: string
}

/** A name as the uniqueness and link checks compare it: no case, accents or extra spaces. */
export const insumoNameKey = (s: string) =>
  s.trim().toLowerCase().replace(/\s+/g, ' ').normalize('NFD').replace(/[̀-ͯ]/g, '')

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

/**
 * Checks an Insumos file row by row. `data` of an ok row is the `Insumo` the page
 * imports; `facility` stays undefined for a blank Sede so the page stamps the active one.
 * Preview cells follow `INSUMO_CSV_COLS`.
 */
export function parseInsumosCsv(
  text: string,
  {
    existingIds = [],
    facilities = [],
    existingSupplies = [],
    suppliers,
    today = localToday(),
  }: ParseInsumosOptions = {},
): CsvParseResult<Insumo> {
  const rows = parseCsvText(text.replace(/^\uFEFF/, ''))
  if (rows.length < 2) return { rows: [], errors: ['El archivo está vacío o sin datos.'] }

  const hdr = rows[0]
  const cId = headerIndex(hdr, 'Identificador único', 'ID')
  const cNom = headerIndex(hdr, 'Nombre del insumo', 'Nombre')
  const cCat = headerIndex(hdr, 'Tipo de insumo', 'Tipo', 'Categoria')
  const cCant = headerIndex(hdr, 'Cantidad en stock', 'Cantidad')
  const cUni = headerIndex(hdr, 'Unidad')
  const cCont = headerIndex(hdr, 'Contenido por unidad')
  const cContUni = headerIndex(hdr, 'Unidad del contenido')
  const cMin = headerIndex(hdr, 'Stock mínimo', 'Mínimo', 'Minimo')
  const cProv = headerIndex(hdr, 'Proveedor')
  const cFecha = headerIndex(hdr, 'Fecha de la última compra', 'Última compra', 'UltimaCompra')
  const cCosto = headerIndex(hdr, 'Costo unitario', 'Costo unit.', 'CostoUnitario')
  const cCreatedAt = headerIndex(hdr, 'Fecha de creación', 'Fecha creación')
  const cNota = headerIndex(hdr, 'Notas del insumo', 'Notas', 'Nota')
  const cSede = headerIndex(hdr, 'Sede')
  const cStock = headerIndex(hdr, 'Nivel de stock', 'Stock')
  const cUbi = headerIndex(hdr, 'Ubicación')

  const errors: string[] = []
  if (cId < 0) errors.push("Falta columna 'Identificador único'.")
  if (cNom < 0) errors.push("Falta columna 'Nombre del insumo'.")
  if (cCat < 0) errors.push("Falta columna 'Tipo de insumo'.")
  if (cCant < 0) errors.push("Falta columna 'Cantidad en stock'.")
  if (cUni < 0) errors.push("Falta columna 'Unidad'.")
  if (cMin < 0) errors.push("Falta columna 'Stock mínimo'.")
  if (cUbi < 0) errors.push("Falta columna 'Ubicación'.")
  if (cCosto < 0) errors.push("Falta columna 'Costo unitario'.")

  const cell = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '')
  const categorias = INSUMO_CATEGORIAS as readonly string[]
  const prefixes = categorias.map(insumoPrefixOf)
  const seen = new Set(existingIds)
  // A blank Sede lands on the only active facility, so it counts as that one here.
  const live = facilities.filter((f) => f.is_active !== false)
  const fallbackFacility = live.length === 1 ? live[0].id : ''
  const nameKey = (facility: string | null | undefined, nombre: string) =>
    `${facility ?? ''}/${insumoNameKey(nombre)}`
  const takenNames = new Set(existingSupplies.map((x) => nameKey(x.facility, x.nombre)))
  const supplierByKey = new Map((suppliers ?? []).map((n) => [insumoNameKey(n), n]))
  const out: CsvPreviewRow<Insumo>[] = []

  rows.slice(1).forEach((r, i) => {
    const id = cell(r, cId)
    const nombre = cell(r, cNom)
    const categoria = cell(r, cCat)
    const rawCant = cell(r, cCant)
    const rawUni = cell(r, cUni)
    const rawCont = cell(r, cCont)
    const rawContUni = cell(r, cContUni)
    const rawMin = cell(r, cMin)
    const proveedor = cell(r, cProv)
    const ultimaCompra = cell(r, cFecha)
    const rawCosto = cell(r, cCosto)
    // Es informativa: al crear por CSV el backend fija la fecha real de creación.
    const createdAt = cell(r, cCreatedAt)
    const nota = cell(r, cNota)
    const sedeRaw = cell(r, cSede)
    // Es calculado según Cantidad y Mínimo; el backend no recibe este valor.
    const stock = cell(r, cStock)
    const ubicacion = cell(r, cUbi)
    const sede = checkFacilityCell(sedeRaw, facilities, 'la del insumo')
    const unidad = INSUMO_UNIDADES.find((u) => u.toLowerCase() === rawUni.toLowerCase())
    const cantidad = parseCommaDecimal(rawCant, 3)
    const minimo = parseCommaDecimal(rawMin, 3)
    const contenido = rawCont ? parseCommaDecimal(rawCont, 3) : null
    const contUnidad = INSUMO_CONTENT_UNITS.find((u) => u === rawContUni.toLowerCase())
    const supplier =
      proveedor && suppliers ? supplierByKey.get(insumoNameKey(proveedor)) : proveedor
    const rowFacility = sede.id ?? (sedeRaw ? '' : fallbackFacility)
    const costo = parseMoneyCell(rawCosto, 'Costo unitario')

    const rowErrors: string[] = []
    const expectedPrefix = INSUMO_TIPO_PREFIX[categoria as keyof typeof INSUMO_TIPO_PREFIX]
    const idError = checkIdCell(id, {
      prefixes,
      expected: expectedPrefix,
      expectedFrom: ['tipo', categoria],
      seen,
    })
    if (idError) rowErrors.push(idError)
    if (!nombre) rowErrors.push('Columna Nombre del insumo: vacío, requerido')
    else if (nombre.length > INSUMO_NAME_MAX)
      rowErrors.push(
        `Columna Nombre del insumo: máximo ${INSUMO_NAME_MAX} caracteres (${nombre.length})`,
      )
    else if (takenNames.has(nameKey(rowFacility, nombre)))
      rowErrors.push(
        `Columna Nombre del insumo: "${nombre}" ya existe en esa sede, en el sistema o en una fila anterior del archivo`,
      )
    if (proveedor && suppliers && !supplier)
      rowErrors.push(
        suppliers.length > 0
          ? `Columna Proveedor: "${proveedor}" no está registrado en Finanzas. Proveedores registrados: ${suppliers.join(', ')}`
          : `Columna Proveedor: "${proveedor}" no está registrado. Regístralo primero en Finanzas, pestaña Proveedores`,
      )
    else if (proveedor.length > INSUMO_SUPPLIER_MAX)
      rowErrors.push(
        `Columna Proveedor: máximo ${INSUMO_SUPPLIER_MAX} caracteres (${proveedor.length})`,
      )
    if (!categoria) rowErrors.push('Columna Tipo de insumo: vacío, requerido')
    else if (!categorias.includes(categoria))
      rowErrors.push(
        `Columna Tipo de insumo: "${categoria}" no reconocido: esperado: ${categorias.join(', ')}`,
      )
    if (!rawCant) rowErrors.push('Columna Cantidad en stock: vacío, requerido')
    else if (cantidad === null)
      rowErrors.push(
        `Columna Cantidad en stock: "${rawCant}" no es válido. Número con coma para hasta 3 decimales, como 1250,5`,
      )
    if (!rawUni) rowErrors.push('Columna Unidad: vacío, requerido')
    else if (!unidad)
      rowErrors.push(
        `Columna Unidad: "${rawUni}" no reconocida: esperado: ${INSUMO_UNIDADES.join(', ')}`,
      )
    if (rawCont && (contenido === null || contenido <= 0))
      rowErrors.push(
        `Columna Contenido por unidad: "${rawCont}" no es válido. Número mayor que 0 con coma para hasta 3 decimales, como 200`,
      )
    if (rawContUni && !contUnidad)
      rowErrors.push(
        `Columna Unidad del contenido: "${rawContUni}" no reconocida: esperado: ${INSUMO_CONTENT_UNITS.join(', ')}`,
      )
    else if (contUnidad && unidad && contUnidad === unidad.toLowerCase())
      rowErrors.push(
        `Columna Unidad del contenido: "${contUnidad}" es la misma Unidad del stock. Déjala vacía`,
      )
    if (!!rawCont !== !!rawContUni)
      rowErrors.push(
        'Columnas Contenido por unidad y Unidad del contenido: van juntas, llena las dos o deja las dos vacías',
      )
    if (!rawMin) rowErrors.push('Columna Nivel de stock mínimo: vacío, requerido')
    else if (minimo === null)
      rowErrors.push(
        `Columna Nivel de stock mínimo: "${rawMin}" no es válido. Número con coma para hasta 3 decimales, como 500`,
      )
    const locationError = checkLocationCell(ubicacion)
    if (locationError) rowErrors.push(locationError)
    if (ultimaCompra && !isRealDate(ultimaCompra))
      rowErrors.push(`Columna Fecha de la última compra: "${ultimaCompra}" debe ser YYYY-MM-DD`)
    else if (ultimaCompra > today)
      rowErrors.push(
        `Columna Fecha de la última compra: "${ultimaCompra}" es fecha futura: debe ser hoy o anterior`,
      )
    if ('error' in costo) rowErrors.push(costo.error)
    const notesError = checkNotesCell(nota, INSUMO_NOTES_MAX, 'Notas del insumo')
    if (notesError) rowErrors.push(notesError)
    if (sede.error) rowErrors.push(sede.error)

    const ok = rowErrors.length === 0
    if (ok) {
      seen.add(id)
      takenNames.add(nameKey(rowFacility, nombre))
    }
    out.push({
      line: i + 2,
      ok,
      error: rowErrors.join('; '),
      cells: [
        id,
        nombre,
        categoria,
        supplier || proveedor,
        rawCant,
        unidad ?? rawUni,
        rawCont,
        contUnidad ?? rawContUni,
        rawMin,
        ubicacion,
        sede.label,
        stock,
        ultimaCompra,
        rawCosto,
        createdAt,
        nota,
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
            proveedor: supplier ?? '',
            contenidoPorUnidad: contenido,
            contenidoUnidad: contUnidad ?? '',
            ubicacion,
            ultimaCompra,
            unit_cost: 'value' in costo ? costo.value : null,
            nota: nota || null,
            // Undefined for a blank Sede: the page fills in the active facility,
            // same as a manual create (see importInsumos in insumosService.ts).
            facility: sede.id,
          }
        : undefined,
    })
  })

  return { rows: out, errors }
}

export const INSUMO_CSV_TEMPLATE_FILENAME = 'plantilla_insumos.csv'

export function insumoCsvTemplate(facilityNames: string[], suppliers?: readonly string[]) {
  return {
    filename: INSUMO_CSV_TEMPLATE_FILENAME,
    headers: INSUMO_CSV_COLS,
    rows: [
      [
        'ALI-001',
        'Concentrado lechero 18%',
        'Alimento',
        suppliers?.[0] ?? 'Solla',
        commaDecimal(1250.5),
        'kg',
        '200',
        'ml',
        '500',
        'Bodega 1',
        facilityNames[0] ?? 'Sede Principal',
        'Suficiente',
        '2025-01-15',
        '15000',
        '2026-11-17',
        'Guardar en lugar seco',
      ],
    ],
  }
}

export function InsumosImportModal({
  existingIds,
  facilities,
  existingSupplies = [],
  suppliers,
  onCancel,
  onImport,
}: {
  existingIds: string[]
  facilities: ImportFacility[]
  existingSupplies?: ParseInsumosOptions['existingSupplies']
  suppliers?: readonly string[]
  onCancel: () => void
  onImport: (rows: Insumo[]) => Promise<CsvImportOutcome>
}) {
  const facilityNames = useMemo(() => facilities.map((f) => f.name), [facilities])
  const specs = useMemo(() => insumoOwnSpecs(INSUMO_CATEGORIAS, undefined, suppliers), [suppliers])
  const shared = useMemo(
    () => insumoSharedColumns(INSUMO_CATEGORIAS, facilityNames),
    [facilityNames],
  )
  return (
    <CsvImportModal<Insumo>
      title="Importar insumos desde CSV o Excel"
      headers={INSUMO_CSV_COLS}
      specs={specs}
      shared={shared}
      errorsFilename="insumos-errores"
      parse={(text) =>
        parseInsumosCsv(text, { existingIds, facilities, existingSupplies, suppliers })
      }
      onImport={onImport}
      onCancel={onCancel}
      template={insumoCsvTemplate(facilityNames, suppliers)}
      // The Sede column is checked against the local copy of the facilities: pull it
      // first, so a facility renamed or deleted elsewhere is not read stale.
      onOpen={() => void syncAfterImport()}
    />
  )
}
