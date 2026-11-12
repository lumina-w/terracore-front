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

export interface ImportColumnSpec {
  col: string
  /** Required: shown with the red asterisk of the form labels. Every column but Notas is. */
  required: boolean
  type: ImportDataType
  desc: string
  ex: string
  note?: ReactNode
}
