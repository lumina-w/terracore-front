import type { ImportColumnSpec } from '@/components/shared/importSpec'
import {
  buildImportSpecs,
  dateRule,
  moneySpec,
  optionsRule,
  textRule,
  type SharedImportColumns,
} from '@/components/shared/importCommon'

/** Herramientas import columns that may be left empty; every other one is required. */
export const TOOL_OPTIONAL_COLS = ['Notas', 'Sede']

/** Longest text the backend takes for a tool name; Notas is capped here. */
export const TOOL_NAME_MAX = 255
export const TOOL_NOTES_MAX = 500

/**
 * Columns of the import, in the order of the Herramientas table on screen. The parser
 * still reads the older names (Condicion, UltimoMantenimiento, CostoCompra,
 * CostoMantenimiento): headers are compared without case, accents or spaces.
 */
export const TOOL_IMPORT_HEADERS = [
  'ID',
  'Nombre',
  'Condición',
  'Último mantenimiento',
  'Costo compra',
  'Costo mantenimiento',
  'Sede',
  'Notas',
] as const

/** The ID, Sede and Notas columns of Herramientas, described by the shared base. */
export function toolSharedColumns(facilityNames: readonly string[] = []): SharedImportColumns {
  return {
    id: {
      desc: 'Identificador único de la herramienta',
      ex: 'HER-016',
      prefixes: [['HER', 'herramienta']],
    },
    facility: { names: facilityNames, desc: 'Sede a la que pertenece la herramienta' },
    notes: {
      desc: 'Observaciones sobre la herramienta',
      ex: 'Revisar el hidráulico',
      max: TOOL_NOTES_MAX,
    },
  }
}

/** The columns only Herramientas has; `toolSharedColumns` adds the shared ones. */
export function toolOwnSpecs(CONDICIONES: readonly string[]): ImportColumnSpec[] {
  const specs: Omit<ImportColumnSpec, 'required'>[] = [
    {
      col: 'Nombre',
      type: 'text',
      desc: 'Nombre de la herramienta',
      ex: 'Tractor New Holland',
      rule: textRule(TOOL_NAME_MAX),
    },
    {
      col: 'Condición',
      type: 'option',
      desc: 'Estado de la herramienta',
      ex: 'Bueno',
      rule: optionsRule([...CONDICIONES]),
      context: [
        'Cuenta en las tarjetas de resumen: Bueno en verde, Regular en amarillo, En mantenimiento y Fuera de servicio en rojo',
      ],
    },
    {
      col: 'Último mantenimiento',
      type: 'date',
      desc: 'Fecha del último mantenimiento',
      ex: '2026-04-01',
      rule: dateRule(['No puede ser futura']),
      context: [
        'Finanzas cuenta el Costo mantenimiento como gasto de herramientas en el mes de esta fecha',
      ],
    },
    {
      ...moneySpec('Costo compra', 'Costo de adquisición en pesos COP', '85000000'),
      context: ['Finanzas lo suma al patrimonio como valor de las herramientas'],
    },
    {
      ...moneySpec('Costo mantenimiento', 'Costo del último mantenimiento en pesos COP', '350000'),
      context: ['Finanzas lo cuenta como gasto en el mes del Último mantenimiento'],
    },
  ]
  return specs.map((s) => ({ ...s, required: !TOOL_OPTIONAL_COLS.includes(s.col) }))
}

/** The whole spec table, in the order of `TOOL_IMPORT_HEADERS`. */
export function toolImportSpecs(
  CONDICIONES: readonly string[],
  facilityNames: string[] = [],
): ImportColumnSpec[] {
  return buildImportSpecs(
    TOOL_IMPORT_HEADERS,
    toolOwnSpecs(CONDICIONES),
    toolSharedColumns(facilityNames),
  )
}
