import type { ImportColumnSpec } from '@/components/shared/importSpec'
import {
  buildImportSpecs,
  dateRule,
  moneySpec,
  optionsRule,
  textRule,
  type SharedImportColumns,
} from '@/components/shared/importCommon'
import { deriveCsvOrder } from '@/lib/fieldOrder'

/** Herramientas import columns that may be left empty; every other one is required. */
export const TOOL_OPTIONAL_COLS = [
  'Notas de la herramienta',
  'Motivo de salida',
  'Fecha de salida',
  'Valor de venta',
  'Nota de salida',
]

/** Longest text the backend takes for a tool name; Notas is capped here. */
export const TOOL_NAME_MAX = 255
export const TOOL_NOTES_MAX = 500
/** Same text as the backend (`inventory/serializers.py`), which refuses a repeated code too. */
export const DUPLICATE_TOOL_CODE_MSG = 'Ya existe una herramienta con este código.'

/**
 * Canonical order of Herramientas fields: shared by the table, the Add/Edit
 * modals and the CSV instructions/template/export.
 */
export const TOOL_FIELD_ORDER = [
  'id',
  'nombre',
  'condicion',
  'ultimoMantenimiento',
  'purchase_cost',
  'maintenance_cost',
  'sede',
  'created_at',
  'notas',
  'acciones',
] as const

export type ToolFieldKey = (typeof TOOL_FIELD_ORDER)[number]

const TOOL_CSV_BY_KEY: Partial<Record<ToolFieldKey, string>> = {
  id: 'Identificador único',
  nombre: 'Nombre de la herramienta',
  condicion: 'Condición de la herramienta',
  ultimoMantenimiento: 'Fecha del último mantenimiento',
  purchase_cost: 'Costo de compra',
  maintenance_cost: 'Costo del último mantenimiento',
  sede: 'Sede',
  notas: 'Notas de la herramienta',
}

/**
 * Columns of the import, derived from `TOOL_FIELD_ORDER`. The parser still
 * reads the older names (Condicion, UltimoMantenimiento, CostoCompra,
 * CostoMantenimiento): headers are compared without case, accents or spaces.
 */
export const TOOL_IMPORT_HEADERS: readonly string[] = deriveCsvOrder(
  TOOL_FIELD_ORDER,
  TOOL_CSV_BY_KEY,
)
export const TOOL_SALE_HEADERS = [
  'Motivo de salida',
  'Fecha de salida',
  'Valor de venta',
  'Nota de salida',
] as const
export const TOOL_EXPORT_HEADERS = [...TOOL_IMPORT_HEADERS, ...TOOL_SALE_HEADERS] as const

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
      col: 'Notas de la herramienta',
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
      col: 'Nombre de la herramienta',
      type: 'text',
      desc: 'Nombre de la herramienta',
      ex: 'Tractor New Holland',
      rule: textRule(TOOL_NAME_MAX),
    },
    {
      col: 'Condición de la herramienta',
      type: 'option',
      desc: 'Estado de la herramienta',
      ex: 'Bueno',
      rule: optionsRule([...CONDICIONES]),
      context: [
        'Cuenta en las tarjetas de resumen: Bueno en verde, Regular en amarillo, En mantenimiento y Fuera de servicio en rojo',
      ],
    },
    {
      col: 'Fecha del último mantenimiento',
      type: 'date',
      desc: 'Fecha del último mantenimiento',
      ex: '2026-04-01',
      rule: dateRule(['No puede ser futura']),
      context: [
        'Finanzas cuenta el Costo mantenimiento como gasto de herramientas en el mes de esta fecha',
      ],
    },
    {
      ...moneySpec('Costo de compra', 'Costo de adquisición en pesos COP', '85000000'),
      context: ['Finanzas lo suma al patrimonio como valor de las herramientas'],
    },
    {
      ...moneySpec(
        'Costo del último mantenimiento',
        'Costo del último mantenimiento en pesos COP',
        '350000',
      ),
      context: ['Finanzas lo cuenta como gasto en el mes del Último mantenimiento'],
    },
    {
      col: 'Motivo de salida',
      type: 'option',
      desc: 'Motivo de salida de la herramienta',
      ex: 'Venta',
      rule: optionsRule(['Venta', 'Baja', 'Otro']),
    },
    {
      col: 'Fecha de salida',
      type: 'date',
      desc: 'Fecha de salida',
      ex: '2026-04-01',
      rule: dateRule(['No puede ser futura']),
    },
    {
      ...moneySpec(
        'Valor de venta',
        'Valor recibido al vender la herramienta en pesos COP',
        '85000000',
      ),
      context: ['Solo se completa cuando el Motivo salida es Venta'],
    },
    {
      col: 'Nota de salida',
      type: 'text',
      desc: 'Motivo o nota de la salida',
      ex: 'Venta a finca vecina',
      rule: textRule(TOOL_NOTES_MAX),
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
    [...TOOL_IMPORT_HEADERS, ...TOOL_SALE_HEADERS],
    toolOwnSpecs(CONDICIONES),
    toolSharedColumns(facilityNames),
  )
}
