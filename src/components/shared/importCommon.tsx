import type { ImportColumnSpec } from './importSpec'
import { RuleList } from './RuleList'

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
 * The column a header names. "Código" (and its spellings) is still read as "ID", so a
 * file made before the rename keeps importing.
 */
const HEADER_ALIASES: Record<string, string> = {
  codigo: 'id',
  code: 'id',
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
  'Número mayor o igual a 0, con punto para hasta 2 decimales, sin puntos de miles, comas ni $'

/** What a 0 means in a money column, appended to the rule: a cost by default. */
export const ZERO_COST = 'Escribe 0 si no tuvo costo'

export const moneyRule = (zeroHint = ZERO_COST) => `${MONEY_BASE}. ${zeroHint}`

export const MONEY_RULE = moneyRule()

const MONEY_RE = /^\d+(\.\d{1,2})?$/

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
  if (!MONEY_RE.test(v)) {
    return { error: `Columna ${label}: "${v}" no es válido. ${moneyRule(zeroHint)}` }
  }
  return { value: Number(v) }
}

export function moneySpec(
  col: string,
  desc: string,
  ex = '250000',
  zeroHint = ZERO_COST,
): Omit<ImportColumnSpec, 'required'> {
  return { col, type: 'number', desc, ex, note: moneyRule(zeroHint) }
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
    note: (
      <RuleList
        items={[
          'Exactamente el nombre de una de las sedes registradas en el sistema, no texto libre',
          ...(facilityNames.length > 0
            ? [
                <>
                  Sedes registradas:
                  <ul className="m-0 list-[circle] pl-4">
                    {facilityNames.map((name) => (
                      <li key={name}>{name}</li>
                    ))}
                  </ul>
                </>,
              ]
            : []),
          'Si dejas este campo vacío se usará la sede activa. Si tienes más de una sede, debes llenar este campo',
        ]}
      />
    ),
  }
}

/**
 * The ID column of every module with a code: `PREFIJO-NNN`, the prefixes allowed and what
 * each one stands for, and whether it must match the type. The same bullets everywhere,
 * in the format of Animales.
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
    col: 'ID',
    type: 'id',
    desc,
    ex,
    note: (
      <RuleList
        items={[
          <>
            Formato exacto: <span className="font-mono font-bold">PREFIJO-NNN</span> (3 dígitos)
          </>,
          prefixes.length === 1 ? (
            <>
              Prefijo: <span className="font-mono">{prefixes[0][0]}</span> ({prefixes[0][1]})
            </>
          ) : (
            <>
              {matchCol ? `Prefijo por ${matchCol.toLowerCase()}:` : 'Prefijos:'}
              <ul className="m-0 list-[circle] pl-4">
                {prefixes.map(([prefix, label]) => (
                  <li key={prefix}>
                    <span className="font-mono">{prefix}</span>: {label}
                  </li>
                ))}
              </ul>
            </>
          ),
          ...(matchCol ? [`El prefijo debe coincidir con la columna ${matchCol}`] : []),
          'Único e irrepetible en el sistema',
          ...(blankGenerates ? ['Si lo dejas vacío, el sistema lo genera'] : []),
        ]}
      />
    ),
  }
}

/** True when `id` is `PREFIX-NNN` for the given prefix. */
export function matchesIdFormat(id: string, prefix: string): boolean {
  return new RegExp(`^${prefix}-\\d{3}$`).test(id)
}

/** The Notas column; `max` is the length the module's backend accepts. */
export function notesSpec(desc: string, ex = '', max = 500): Omit<ImportColumnSpec, 'required'> {
  return { col: 'Notas', type: 'text', desc, ex, note: `Opcional. Hasta ${max} caracteres` }
}

/** A list of allowed values as bullets: "Exactamente uno de:". */
export function optionsNote(items: string[], lead = 'Exactamente uno de:') {
  return <RuleList lead={lead} items={items} />
}
