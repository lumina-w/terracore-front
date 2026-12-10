import type { ReactNode } from 'react'
import type { ImportColumnSpec, ImportRule } from '@/components/shared/importSpec'
import { RuleList } from '@/components/shared/RuleList'

/**
 * Column rules that mean the same in every module's CSV/Excel import, so the spec table
 * reads the same text wherever the column appears and every parser applies the same check.
 */

/** A header as the parsers compare it: no case, accents, dots, spaces, underscores or hyphens. */
export function headerKey(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[.\s_-]/g, '')
}

/**
 * The column a header names. "Identificador único", "ID" and "Código" (and their spellings)
 * are one column, so a file made before either rename keeps importing.
 */
const HEADER_ALIASES: Record<string, string> = {
  codigo: 'id',
  code: 'id',
  identificadorunico: 'id',
}

export function canonicalHeader(h: string): string {
  const k = headerKey(h)
  return HEADER_ALIASES[k] ?? k
}

/** Index of each wanted column in a header row, -1 when missing; aliases included. */
export function headerIndex(header: string[], ...names: string[]): number {
  const keys = header.map(canonicalHeader)
  for (const n of names) {
    const i = keys.indexOf(canonicalHeader(n))
    if (i >= 0) return i
  }
  return -1
}

const MONEY_BASE =
  'Número mayor o igual a 0, con coma para hasta 2 decimales, sin puntos de miles ni $'

/** What a 0 means in a money column, appended to the rule: a cost by default. */
export const ZERO_COST = 'Escribe 0 si no tuvo costo'

export const moneyRule = (zeroHint = ZERO_COST) => `${MONEY_BASE}. ${zeroHint}`

export const MONEY_RULE = moneyRule()

/**
 * A money cell under `MONEY_RULE`: the value, or the message to show. Empty is reported
 * as required (0 is a value). The same check in every module, so `1.500` is never read
 * as 1.5 in one import and refused in another.
 */
export function parseMoneyCell(
  raw: string,
  label: string,
  zeroHint = ZERO_COST,
): { value: number } | { error: string } {
  const v = (raw ?? '').trim()
  if (!v) return { error: `Columna ${label}: vacío (requerido). ${zeroHint}` }
  const value = parseCommaDecimal(v, 2)
  if (value === null) {
    return { error: `Columna ${label}: "${v}" no es válido. ${moneyRule(zeroHint)}` }
  }
  return { value }
}

export function moneySpec(
  col: string,
  desc: string,
  ex = '250000',
  zeroHint = ZERO_COST,
): Omit<ImportColumnSpec, 'required'> {
  return {
    col,
    type: 'number',
    desc,
    ex,
    rule: decimalRule(2, ['Rango: desde 0'], [zeroHint]),
  }
}

/** The Sede column of every module: a registered facility, or empty for the active one. */
export function facilitySpec(
  facilityNames: string[],
  desc = 'Sede a la que pertenece el registro',
): Omit<ImportColumnSpec, 'required'> {
  return {
    col: 'Sede',
    type: 'option',
    desc,
    ex: facilityNames[0] ?? 'Finca principal',
    rule: {
      format: 'Una sede de la lista',
      values: facilityNames.length > 0 ? facilityNames : ['Las sedes registradas en el sistema'],
      rules: [
        'El nombre exacto de una de las sedes registradas en el sistema, no texto libre',
        'No puede ser una sede desactivada',
        'Si la dejas vacía se usa la sede activa',
        'Si tienes más de una sede, es obligatoria',
      ],
    },
  }
}

/**
 * The ID column of every module with a code: `PREFIJO-NNN`, the prefixes allowed and what
 * each one stands for, and whether it must match the type. The same bullets everywhere.
 */
export function idSpec({
  desc,
  ex,
  prefixes,
  matchCol,
  blankGenerates = false,
}: {
  desc: string
  ex: string
  /** [prefix, what it stands for]: one per type, or the module's only one. */
  prefixes: readonly (readonly [string, string])[]
  /** The column the prefix has to agree with ("Tipo"), when the prefix comes from a type. */
  matchCol?: string
  /** An empty cell is filled by the system instead of being an error. */
  blankGenerates?: boolean
}): Omit<ImportColumnSpec, 'required'> {
  return {
    col: 'Identificador único',
    type: 'id',
    desc,
    ex,
    rule: {
      format: 'PREFIJO-NNN',
      values: prefixes.map(([prefix, label]) => (
        <>
          <span className="font-mono font-bold">{prefix}</span>: {label}
        </>
      )),
      rules: [
        'NNN son 3 dígitos',
        ...(matchCol ? [`El prefijo debe coincidir con la columna ${matchCol}`] : []),
        'Único e irrepetible en el sistema',
        ...(blankGenerates ? ['Si lo dejas vacío, el sistema lo genera'] : []),
      ],
    },
  }
}

/** True when `id` is `PREFIX-NNN` for the given prefix. */
export function matchesIdFormat(id: string, prefix: string): boolean {
  return new RegExp(`^${prefix}-\\d{3}$`).test(id)
}

/** Free text up to `max` characters: the rule of every text column. */
export const textRule = (max: number, rules?: ReactNode[]): ImportRule => ({
  format: 'Texto',
  values: [`Texto libre, hasta ${max} caracteres`],
  rules,
})

/** One value of a list; each option a bullet, in its own style. */
export const optionsRule = (values: ReactNode[], rules?: ReactNode[]): ImportRule => ({
  format: 'Una opción de la lista',
  values,
  rules,
})

/** A calendar date. */
export const dateRule = (rules?: ReactNode[]): ImportRule => ({
  format: 'YYYY-MM-DD',
  values: ['Solo este formato, no DD/MM/YYYY ni otro'],
  rules,
})

/** The Notas column; `max` is the length the module's backend accepts. */
export function notesSpec(
  desc: string,
  ex = '',
  max = 500,
  col = 'Notas',
): Omit<ImportColumnSpec, 'required'> {
  return { col, type: 'text', desc, ex, rule: textRule(max, ['Puede ir vacía']) }
}

/** A list of allowed values as bullets: "Exactamente uno de:". */
export function optionsNote(items: string[], lead = 'Exactamente uno de:') {
  return <RuleList lead={lead} items={items} />
}

/*
 * Shared cell checks. Every parser calls these for the columns all modules share, so a
 * Sede, Ubicación, Notas or ID cell is accepted or refused the same way, with the same
 * message, whichever module the file is for.
 */

/** A facility as the Sede column reads it; `is_active: false` does not count as "several". */
export interface ImportFacility {
  id: string
  name: string
  is_active?: boolean
}

/** A facility name as the CSV match reads it: no case, accents or extra spaces. */
function facilityKey(name: string): string {
  return name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase()
}

/**
 * Resolves a Sede cell to a facility id by exact name, ignoring case, accents and
 * repeated spaces. Null for a blank cell or a name that matches nothing.
 */
export function resolveFacilityIdCSV(
  raw: string,
  facilities: readonly { id: string; name: string }[],
): string | null {
  const name = facilityKey(raw)
  if (!name) return null
  return facilities.find((f) => facilityKey(f.name) === name)?.id ?? null
}

/**
 * Checks a Sede cell. `id` is undefined for a blank cell (the page stamps the active
 * facility) and `label` is what the preview shows. `owner` completes the message:
 * "la del animal", "la del insumo".
 */
export function checkFacilityCell(
  raw: string,
  facilities: readonly ImportFacility[],
  owner: string,
): { id: string | undefined; label: string; error?: string } {
  const value = (raw ?? '').trim()
  if (!value) {
    const several = facilities.filter((f) => f.is_active !== false).length > 1
    return several
      ? {
          id: undefined,
          label: '',
          error: `Columna Sede: vacía. Con más de una sede debes indicar ${owner}`,
        }
      : { id: undefined, label: 'Sede activa' }
  }
  const id = resolveFacilityIdCSV(value, facilities)
  if (id === null) {
    const registered =
      facilities.length > 0
        ? `Sedes registradas: ${facilities.map((f) => f.name).join(', ')}`
        : 'No hay sedes registradas.'
    return {
      id: undefined,
      label: value,
      error: `Columna Sede: "${value}" no es una sede registrada. ${registered}`,
    }
  }
  const match = facilities.find((f) => f.id === id)
  if (match?.is_active === false) {
    return {
      id: undefined,
      label: match.name,
      error: `Columna Sede: "${match.name}" está desactivada. Actívala en Sedes o elige otra`,
    }
  }
  return { id, label: match?.name ?? value }
}

/** Most characters a Ubicación takes in every module (the backend `location` field). */
export const LOCATION_MAX = 255

/** Checks a required Ubicación cell; null when it is fine. */
export function checkLocationCell(value: string, max = LOCATION_MAX): string | null {
  const v = (value ?? '').trim()
  if (!v) return 'Columna Ubicación: vacío (requerido)'
  if (v.length > max) return `Columna Ubicación: máximo ${max} caracteres (${v.length})`
  return null
}

/** Checks a notes cell against the module's limit; null when it is fine. `col` is its header. */
export function checkNotesCell(value: string, max: number, col = 'Notas'): string | null {
  const length = (value ?? '').trim().length
  return length > max ? `Columna ${col}: máximo ${max} caracteres (${length})` : null
}

/**
 * Checks an ID cell: `PREFIJO-NNN`, the prefix the row's type expects, and unique against
 * the system and the earlier rows of the file (`seen`; the caller adds the IDs of the
 * rows it accepts). A blank cell is an error unless `blankGenerates`.
 */
export function checkIdCell(
  id: string,
  {
    prefixes,
    expected,
    expectedFrom,
    seen,
    blankGenerates = false,
  }: {
    /** Every prefix the module accepts. */
    prefixes: readonly string[]
    /** The prefix this row must use, when it comes from another column. */
    expected?: string
    /** The column and value `expected` comes from: ["tipo", "Bovino"]. */
    expectedFrom?: readonly [string, string]
    seen: ReadonlySet<string>
    blankGenerates?: boolean
  },
): string | null {
  const v = (id ?? '').trim()
  if (!v) return blankGenerates ? null : 'Columna Identificador único: vacío (requerido)'
  // A well-formed code with another prefix is a prefix mistake, not a format one: say which
  // prefix the row's type expects.
  const prefix =
    prefixes.find((p) => matchesIdFormat(v, p)) ??
    (expected && /^[A-Z]+-\d{3}$/.test(v) ? v.split('-')[0] : undefined)
  if (!prefix) {
    return `Columna Identificador único: "${v}" formato inválido: debe ser PREFIJO-NNN (ej: ${prefixes[0]}-001)`
  }
  if (expected && prefix !== expected) {
    const from = expectedFrom ? ` al ${expectedFrom[0]} "${expectedFrom[1]}"` : ''
    return `Columna Identificador único: prefijo "${prefix}" no corresponde${from}: esperado "${expected}"`
  }
  if (seen.has(v))
    return `Columna Identificador único: "${v}" duplicado: ya existe en el sistema o se repite en el archivo`
  return null
}

/** The Ubicación column: free text inside the facility, the same rule in every module. */
export function locationSpec(
  desc: string,
  ex: string,
  examples: string,
  max = LOCATION_MAX,
): Omit<ImportColumnSpec, 'required'> {
  return {
    col: 'Ubicación',
    type: 'text',
    desc,
    ex,
    rule: textRule(max, ['Si la sede aún no la tiene, se agrega a sus ubicaciones']),
    context: [`Es un lugar dentro de la sede: una misma sede puede tener ${examples}`],
  }
}

/**
 * The columns every module shares, described once here so their rule reads the same in
 * every import. A module names the ones it has and passes only its own columns in `specs`;
 * the parser checks the cells with the `check*Cell` helpers of `importCommon`.
 */
export interface SharedImportColumns {
  /** ID: required unless `blankGenerates`. */
  id?: Parameters<typeof idSpec>[0] & { context?: ReactNode[] }
  /** Sede: required (when there is only one active facility, blank uses it). */
  facility?: { names: readonly string[]; desc: string; context?: ReactNode[] }
  /** Ubicación: required unless `optional`; `rules` and `context` add to the shared ones. */
  location?: {
    desc: string
    ex: string
    examples: string
    max?: number
    optional?: boolean
    rules?: ReactNode[]
    context?: ReactNode[]
  }
  /** Notas: optional; `max` is what the module's backend accepts. */
  /** `col` is the module's name for it ("Notas del animal"); `Notas` by default. */
  notes?: { desc: string; ex?: string; max: number; col?: string }
}

/** The module's columns plus the shared ones, in the order of `order`. */
export function buildImportSpecs(
  order: readonly string[],
  specs: readonly ImportColumnSpec[],
  shared: SharedImportColumns = {},
): ImportColumnSpec[] {
  const base: ImportColumnSpec[] = []
  if (shared.id) {
    const { context, ...id } = shared.id
    base.push({ ...idSpec(id), context, required: !id.blankGenerates })
  }
  if (shared.facility) {
    const { names, desc, context } = shared.facility
    base.push({ ...facilitySpec([...names], desc), context, required: true })
  }
  if (shared.location) {
    const { desc, ex, examples, max, optional, rules = [], context = [] } = shared.location
    const spec = locationSpec(desc, ex, examples, max)
    base.push({
      ...spec,
      rule: spec.rule && { ...spec.rule, rules: [...(spec.rule.rules ?? []), ...rules] },
      context: [...(spec.context ?? []), ...context],
      required: !optional,
    })
  }
  if (shared.notes) {
    const { desc, ex, max, col } = shared.notes
    base.push({ ...notesSpec(desc, ex, max, col), required: false })
  }
  const all = [...base, ...specs.filter((s) => !base.some((b) => b.col === s.col))]
  // Compared like headers, so an order that still says "ID" places the shared Identificador único.
  const keys = order.map(canonicalHeader)
  const at = (col: string) => {
    const i = keys.indexOf(canonicalHeader(col))
    return i < 0 ? order.length : i
  }
  return all.sort((a, b) => at(a.col) - at(b.col))
}

/** "Columnas requeridas: todas excepto Sede y Notas.", from the specs themselves. */
export function requiredSummary(specs: readonly ImportColumnSpec[]): string {
  const optional = specs.filter((s) => !s.required).map((s) => s.col)
  if (optional.length === 0) return 'Todas las columnas son obligatorias.'
  const list =
    optional.length === 1
      ? optional[0]
      : `${optional.slice(0, -1).join(', ')} y ${optional[optional.length - 1]}`
  return `Columnas requeridas: todas excepto ${list}.`
}

/**
 * Every decimal of an import, whatever it measures (money, weight, area, quantity, hours):
 * a comma before the decimals ("445,5"), at most `decimals` of them, no thousands
 * separators. The forms show the same comma, and a workbook's numbers reach the parsers
 * written this way (`readImportFile`). Null when the cell is not such a number.
 */
export function parseCommaDecimal(raw: string, decimals = 2): number | null {
  const v = (raw ?? '').trim()
  if (!new RegExp(`^\\d+(,\\d{1,${decimals}})?$`).test(v)) return null
  return Number(v.replace(',', '.'))
}

/** A number as a comma-decimal cell: what templates and exports write ("445,5"). */
export const commaDecimal = (n: number | string | null | undefined): string =>
  n == null || n === '' ? '' : String(n).replace('.', ',')

/** The Regla of a decimal column: `0,00` (or `0,000`), comma, no thousands. */
export function decimalRule(
  decimals: number,
  values: ReactNode[],
  rules: ReactNode[] = [],
): ImportRule {
  return {
    format: `0,${'0'.repeat(decimals)}`,
    values,
    rules: [
      `Coma para los decimales, hasta ${decimals}`,
      'Sin puntos de miles, unidades ni $',
      'En un CSV va entre comillas cuando lleva decimales ("445,50"): la coma también separa las columnas. En Excel se escribe como un número normal',
      ...rules,
    ],
  }
}
