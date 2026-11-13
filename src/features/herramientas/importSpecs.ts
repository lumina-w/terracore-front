import type { ImportColumnSpec } from '@/components/shared/importSpec'
import { facilitySpec, moneySpec, notesSpec, optionsNote } from '@/components/shared/importCommon'

/** Herramientas import columns that may be left empty; every other one is required. */
export const TOOL_OPTIONAL_COLS = ['Notas', 'Sede']

/**
 * Columns of the import, in the order of the Herramientas table on screen (the ID is
 * shown in the Herramienta cell, before the name). Sede is import-only and goes last.
 */
export const TOOL_IMPORT_HEADERS = [
  'ID',
  'Nombre',
  'Condicion',
  'UltimoMantenimiento',
  'CostoCompra',
  'CostoMantenimiento',
  'Notas',
  'Sede',
] as const

const required = (col: string) => !TOOL_OPTIONAL_COLS.includes(col)

export function toolImportSpecs(
  CONDICIONES: readonly string[],
  facilityNames: string[] = [],
): ImportColumnSpec[] {
  return [
    {
      col: 'ID',
      required: required('ID'),
      type: 'text',
      desc: 'Identificador único de la herramienta',
      ex: 'HER-016',
      note: 'No puede repetirse en el archivo ni existir ya en el sistema',
    },
    {
      col: 'Nombre',
      required: required('Nombre'),
      type: 'text',
      desc: 'Nombre de la herramienta',
      ex: 'Tractor New Holland',
      note: null,
    },
    {
      col: 'Condicion',
      required: required('Condicion'),
      type: 'option',
      desc: 'Estado de la herramienta',
      ex: 'Bueno',
      note: optionsNote([...CONDICIONES]),
    },
    {
      col: 'UltimoMantenimiento',
      required: required('UltimoMantenimiento'),
      type: 'date',
      desc: 'Fecha del último mantenimiento',
      ex: '2026-04-01',
      note: 'Solo YYYY-MM-DD',
    },
    {
      ...moneySpec('CostoCompra', 'Costo de adquisición en COP', '85000000'),
      required: required('CostoCompra'),
    },
    {
      ...moneySpec('CostoMantenimiento', 'Costo del último mantenimiento en COP', '350000'),
      required: required('CostoMantenimiento'),
    },
    {
      ...notesSpec('Observaciones sobre la herramienta', 'Revisar el hidráulico'),
      required: required('Notas'),
    },
    {
      ...facilitySpec(facilityNames, 'Sede a la que pertenece la herramienta'),
      required: required('Sede'),
    },
  ]
}
