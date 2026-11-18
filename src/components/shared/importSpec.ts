import type { ReactNode } from 'react'

/** The kind of value a column holds, shown in the "Tipo" column of the spec table. */
export type ImportDataType = 'text' | 'number' | 'date' | 'bool' | 'option' | 'id'

export const DATA_TYPE_LABEL: Record<ImportDataType, string> = {
  text: 'Texto',
  number: 'Número',
  date: 'Fecha',
  bool: 'Sí/No',
  option: 'Opción',
  id: 'Identificador único',
}

/**
 * The Regla of a column, always in this order: "Formato exacto" (the shape of the value,
 * with its dashes: `PREFIJO-NNN`, `YYYY-MM-DD`, `0,00`, Texto, Una opción de la lista),
 * then what can go in it as bullets (each option of a list, "Texto libre, hasta N", a
 * range), then the other rules, one sentence per bullet.
 */
export interface ImportRule {
  format: ReactNode
  /** The options (kept in their own style: mono prefixes, bold labels), free text or range. */
  values?: ReactNode[]
  /** The rest of the rules, one sentence each. */
  rules?: ReactNode[]
}

export interface ImportColumnSpec {
  col: string
  /** Required: shown with the red asterisk of the form labels. Every column but Notas is. */
  required: boolean
  type: ImportDataType
  desc: string
  /** One value, from the same example record as every other column of the module. */
  ex: string
  /**
   * Why `ex` is empty, when the example record leaves this column blank ("Vacía: solo con
   * Pérdida total"). The Ejemplo cell is never blank: it shows the value or this reason.
   */
  exEmpty?: string
  rule?: ImportRule
  /**
   * What the column means elsewhere (how other modules use it): explanatory sentences,
   * shown in a card under the description, one per bullet.
   */
  context?: ReactNode[]
  /** Free-form rule of a module not moved to `rule` yet. */
  note?: ReactNode
}
