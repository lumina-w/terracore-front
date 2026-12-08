import type { ImportColumnSpec } from '@/components/shared/importSpec'
import {
  LOCATION_MAX,
  buildImportSpecs,
  dateRule,
  decimalRule,
  moneySpec,
  optionsRule,
  textRule,
  type SharedImportColumns,
} from '@/components/shared/importCommon'
import { deriveCsvOrder } from '@/lib/fieldOrder'
import { DOSE_UNITS } from '@/features/salud-animal/types'

/**
 * Canonical order of Salud animal (Historial) fields: shared by the table,
 * the Add/Edit modals and the CSV instructions/template/export.
 */
export const VAC_FIELD_ORDER = [
  'id',
  'animal',
  'tipo',
  'detalle',
  'aplicada',
  'sede',
  'ubicacion',
  'proxima',
  'dosis',
  'insumo',
  'lote',
  'resultado',
  'estadoProxima',
  'veterinario',
  'horas',
  'aplicadaPor',
  'treatment_cost',
  'costo',
  'created_at',
  'notas',
  'acciones',
] as const

export type VacFieldKey = (typeof VAC_FIELD_ORDER)[number]

const VAC_CSV_BY_KEY: Partial<Record<VacFieldKey, string | readonly string[]>> = {
  animal: 'Animal (nombre e identificador)',
  tipo: 'Tipo de evento',
  detalle: 'Vacuna o medicamento',
  aplicada: 'Fecha de aplicación',
  sede: 'Sede',
  ubicacion: 'Ubicación',
  proxima: 'Fecha de la próxima dosis',
  dosis: ['Dosis aplicada', 'Unidad'],
  resultado: 'Resultado del tratamiento',
  estadoProxima: 'Próxima dosis aplicada',
  veterinario: 'Veterinario',
  horas: 'Horas de trabajo',
  treatment_cost: 'Costo',
  notas: 'Notas del evento',
  created_at: 'Fecha de creación',
}

/**
 * Columns of the health-history import, derived from `VAC_FIELD_ORDER` (Unidad
 * next to Dosis), then the ones the table does not show as their own column.
 * Template, spec table, preview and export all use it.
 */
export const VAC_COLUMNS: readonly string[] = [
  ...deriveCsvOrder(VAC_FIELD_ORDER, VAC_CSV_BY_KEY).filter(
    (column) => column !== 'Notas del evento',
  ),
  'Código',
  'Hora de la próxima dosis',
  'Aplicada por',
  'Insumo usado',
  'Cantidad descontada',
  'Insumo de dosis',
  'Costo total',
  'Fecha próxima aplicada',
  'Registro próxima dosis',
  'Cantidad usada dosis',
  'Cantidad dosis',
  'Unidad insumo dosis',
  'Costo por unidad de la dosis',
  'Movimiento dosis',
  'Costo producto',
  'Estado anterior',
  'Próxima vencida',
  'Próxima por vencer',
  'Lote del medicamento',
  'Hallazgos',
  'Estado nuevo',
  'Notas del evento',
]

/** Always required; the rest depend on the event type (see vacImportSpecs) or are optional. */
export const VAC_REQUIRED_COLS: string[] = [
  'Animal (nombre e identificador)',
  'Tipo de evento',
  'Fecha de aplicación',
  'Veterinario',
  'Horas de trabajo',
  'Costo',
]

/** Columns that may be missing from the file: every one but the always-required. */
export const VAC_OPTIONAL_COLS: string[] = VAC_COLUMNS.filter((c) => !VAC_REQUIRED_COLS.includes(c))

/** Accepted values of Tipo de evento. */
export const VAC_TYPE_OPTIONS = ['Vacunación', 'Tratamiento', 'Revisión', 'Cambio de estado']

/** Accepted values of Estado nuevo. Fallecido goes through the animal's exit. */
export const VAC_STATUS_OPTIONS = ['Saludable', 'Enfermo', 'En tratamiento', 'Cuarentena']

/** Accepted values of Resultado. A new record is never "pendiente". */
export const VAC_RESULT_OPTIONS = ['exitoso', 'reacción (también reaccion o reacción adversa)']

export const VAC_NOTES_MAX = 500

const required = (col: string) => VAC_REQUIRED_COLS.includes(col)

/** Shared Notas column for Salud animal. */
export function vacSharedColumns(): SharedImportColumns {
  return {
    notes: {
      col: 'Notas del evento',
      desc: 'Observaciones del evento',
      ex: 'Sin novedad',
      max: VAC_NOTES_MAX,
    },
  }
}

/** The spec table, listing by name the vaccines in Insumos (category Vacuna) and the users. */
export function vacImportSpecs(
  vaccineNames: string[],
  vetNames: string[] = [],
  facilityNames: string[] = [],
): ImportColumnSpec[] {
  const specs: Omit<ImportColumnSpec, 'required'>[] = [
    {
      col: 'Fecha de creación',
      type: 'date',
      desc: 'Fecha en que se creó el registro',
      ex: '2026-11-17',
      rule: {
        format: 'YYYY-MM-DD',
        rules: ['La asigna el sistema al importar. No la edites ni la llenes manualmente.'],
      },
    },
    ...[
      'Código',
      'Hora de la próxima dosis',
      'Aplicada por',
      'Insumo usado',
      'Cantidad descontada',
      'Insumo de dosis',
      'Costo total',
      'Fecha próxima aplicada',
      'Registro próxima dosis',
      'Cantidad usada dosis',
      'Cantidad dosis',
      'Unidad insumo dosis',
      'Costo por unidad de la dosis',
      'Movimiento dosis',
      'Costo producto',
      'Estado anterior',
      'Próxima vencida',
      'Próxima por vencer',
    ].map((col) => ({
      col,
      type: 'text' as const,
      desc: 'Valor generado por el sistema',
      ex: col.includes('Código')
        ? 'VAC-001'
        : col.includes('Hora')
          ? '08:30'
          : col.includes('Costo')
            ? '25000'
            : col.includes('Fecha')
              ? '2026-03-14'
              : 'No aplica',
      rule: {
        format: 'texto',
        rules: ['Solo referencia: el sistema lo calcula y no se importa manualmente.'],
      },
    })),
    {
      col: 'Animal (nombre e identificador)',
      type: 'option',
      desc: 'Animal al que corresponde el evento',
      ex: 'Lola',
      rule: {
        format: 'nombre_animal',
        values: [
          'El nombre de un animal registrado en Animales (también acepta su ID, como BOV-001)',
        ],
        rules: [
          'Conexión interna: el sistema valida el nombre y lo enlaza con el animal registrado',
          'El nombre debe ser único: si dos animales se llaman igual, cambia el nombre de uno o usa su ID',
          'En el formulario se elige de la lista',
        ],
      },
      context: ['En la vista previa, debajo del nombre se ve el ID del animal enlazado'],
    },
    {
      col: 'Tipo de evento',
      type: 'option',
      desc: 'Qué se registró',
      ex: 'Vacunación',
      rule: optionsRule(VAC_TYPE_OPTIONS),
    },
    {
      col: 'Vacuna o medicamento',
      type: 'option',
      desc: 'Vacuna aplicada, o medicamento de un tratamiento',
      ex: vaccineNames[0] ?? 'Aftosa',
      rule: {
        format: 'nombre_insumo',
        values:
          vaccineNames.length > 0
            ? vaccineNames
            : ['Las vacunas registradas en Insumos con categoría Vacuna'],
        rules: [
          'Obligatoria en Vacunación y Tratamiento',
          'Conexión interna en Vacunación: el sistema valida el nombre y lo enlaza con el insumo de categoría Vacuna (sin importar mayúsculas ni tildes)',
          'Si dos insumos se llaman igual, se usa el de la sede del animal',
          'En Tratamiento acepta cualquier nombre de medicamento',
          'Vacía en Revisión y Cambio de estado',
        ],
      },
    },
    {
      col: 'Fecha de aplicación',
      type: 'date',
      desc: 'Fecha del evento',
      ex: '2025-03-14',
      rule: dateRule([
        'No puede ser futura',
        'No puede ser posterior a la salida del animal del hato',
      ]),
    },
    {
      col: 'Sede',
      type: 'option',
      desc: 'Sede donde estaba el animal ese día',
      ex: facilityNames[0] ?? 'Finca principal',
      exEmpty: 'Vacía: se toma del historial del animal',
      rule: {
        format: 'Una sede de la lista',
        values: facilityNames.length > 0 ? facilityNames : ['Las sedes registradas en el sistema'],
        rules: [
          'Si la dejas vacía, TerraCore la toma del historial del animal en la fecha Aplicada',
          'Si la informas, debe coincidir con la sede donde estaba el animal ese día',
        ],
      },
    },
    {
      col: 'Ubicación',
      type: 'text',
      desc: 'Ubicación (potrero, corral) donde estaba el animal ese día',
      ex: 'Potrero 1',
      exEmpty: 'Vacía: se toma del historial del animal',
      rule: textRule(LOCATION_MAX, [
        'Si la dejas vacía, TerraCore la toma del historial del animal en la fecha Aplicada',
        'Si la informas, debe pertenecer a la sede y coincidir con el historial del animal',
      ]),
    },
    {
      col: 'Fecha de la próxima dosis',
      type: 'date',
      desc: 'Fecha programada de la próxima dosis',
      ex: '2026-03-14',
      rule: dateRule(['No puede ser anterior a Aplicada', 'Puede ir vacía']),
    },
    {
      col: 'Dosis aplicada',
      type: 'number',
      desc: 'Cantidad aplicada',
      ex: '2',
      rule: decimalRule(
        3,
        ['Mayor que 0'],
        ['Obligatoria en Vacunación y Tratamiento', 'Vacía en Revisión y Cambio de estado'],
      ),
    },
    {
      col: 'Unidad',
      type: 'option',
      desc: 'Unidad de la dosis',
      ex: 'ml',
      rule: optionsRule(
        [...DOSE_UNITS],
        [
          'Obligatoria en Vacunación y Tratamiento',
          'ml y cc son equivalentes',
          'Vacía en Revisión y Cambio de estado',
        ],
      ),
    },
    {
      col: 'Resultado del tratamiento',
      type: 'option',
      desc: 'Resultado de la dosis aplicada',
      ex: 'exitoso',
      rule: optionsRule(VAC_RESULT_OPTIONS, [
        'Obligatorio en Vacunación y Tratamiento',
        'Vacío en Revisión y Cambio de estado',
      ]),
    },
    {
      col: 'Próxima dosis aplicada',
      type: 'bool',
      desc: 'La próxima dosis ya se aplicó',
      ex: 'No',
      rule: optionsRule(['Sí', 'No'], ['Si se deja vacía se toma como No']),
    },
    {
      col: 'Veterinario',
      type: 'option',
      desc: 'Veterinario o responsable del evento',
      ex: vetNames[0] ?? 'Ana Gómez',
      rule: {
        format: 'nombre_usuario',
        values:
          vetNames.length > 0
            ? vetNames
            : ['El nombre o el correo de un usuario registrado en Usuarios'],
        rules: [
          'Conexión interna: el sistema valida el nombre o correo y lo enlaza con el usuario',
          'Si dos usuarios se llaman igual, escribe su correo',
          'En el formulario se elige de la lista',
        ],
      },
    },
    {
      col: 'Horas de trabajo',
      type: 'number',
      desc: 'Horas trabajadas en el evento',
      ex: '2',
      rule: decimalRule(2, ['Mayor o igual a 0']),
    },
    moneySpec('Costo', 'Costo extra en COP (mano de obra u otros gastos)', '25000'),
    {
      col: 'Lote del medicamento',
      type: 'text',
      desc: 'Lote de la vacuna',
      ex: 'L-2025-03',
      rule: textRule(100, ['Puede ir vacía']),
    },
    {
      col: 'Hallazgos',
      type: 'text',
      desc: 'Lo que encontró la revisión',
      ex: 'Sin hallazgos',
      exEmpty: 'Vacía: solo se llena en una Revisión',
      rule: textRule(VAC_NOTES_MAX, [
        'Obligatoria en Revisión',
        'Vacía en los demás tipos de evento',
      ]),
    },
    {
      col: 'Estado nuevo',
      type: 'option',
      desc: 'Estado de salud que queda en el animal',
      ex: 'En tratamiento',
      exEmpty: 'Vacía: solo se llena en un Cambio de estado',
      rule: optionsRule(VAC_STATUS_OPTIONS, [
        'Obligatorio en Cambio de estado',
        'Fallecido se registra desde Dar de baja del animal',
        'Vacío en los demás tipos de evento',
      ]),
    },
  ]
  return buildImportSpecs(
    VAC_COLUMNS,
    specs.map((s) => ({ ...s, required: required(s.col) })),
    vacSharedColumns(),
  )
}
