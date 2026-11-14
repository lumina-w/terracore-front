import type { ImportColumnSpec } from '@/components/shared/importSpec'
import { moneySpec, notesSpec, optionsNote } from '@/components/shared/importCommon'
import { DOSE_UNITS } from './types'

/**
 * Columns of the health-history import, in the order of the Historial table (Unidad next to
 * Dosis), then the ones the table does not show as their own column. Template, spec table,
 * preview and export all use it.
 */
export const VAC_COLUMNS = [
  'Animal',
  'Tipo de evento',
  'Vacuna',
  'Aplicada',
  'Sede',
  'Ubicación',
  'Próxima dosis',
  'Dosis',
  'Unidad',
  'Resultado',
  'Próxima dosis aplicada',
  'Veterinario',
  'Costo',
  'Notas',
  'Lote',
  'Hallazgos',
  'Estado nuevo',
] as const

/** Always required; the rest depend on the event type (see vacImportSpecs) or are optional. */
export const VAC_REQUIRED_COLS: string[] = ['Animal', 'Aplicada', 'Costo']

/** Columns that may be missing from the file: every one but the always-required. */
export const VAC_OPTIONAL_COLS: string[] = VAC_COLUMNS.filter((c) => !VAC_REQUIRED_COLS.includes(c))

/** Accepted values of Tipo de evento. Empty is a vaccination. */
export const VAC_TYPE_OPTIONS = ['Vacunación', 'Tratamiento', 'Revisión', 'Cambio de estado']

/** Accepted values of Estado nuevo. Fallecido goes through the animal's exit. */
export const VAC_STATUS_OPTIONS = ['Saludable', 'Enfermo', 'En tratamiento', 'Cuarentena']

/** Accepted values of Resultado. A new record is never "pendiente". */
export const VAC_RESULT_OPTIONS = ['exitoso', 'reacción (también reaccion o reacción adversa)']

const required = (col: string) => VAC_REQUIRED_COLS.includes(col)

/** The spec table, listing by name the vaccines in Insumos (category Vacuna) and the users. */
export function vacImportSpecs(
  vaccineNames: string[],
  vetNames: string[] = [],
): ImportColumnSpec[] {
  const specs: Omit<ImportColumnSpec, 'required'>[] = [
    {
      col: 'Animal',
      type: 'text',
      desc: 'Código del animal ya registrado',
      ex: 'BOV-001',
      note: 'Debe existir en Animales',
    },
    {
      col: 'Tipo de evento',
      type: 'option',
      desc: 'Qué se registró',
      ex: 'Vacunación',
      note: optionsNote(VAC_TYPE_OPTIONS, 'Uno de (vacío = Vacunación):'),
    },
    {
      col: 'Vacuna',
      type: 'option',
      desc: 'Vacuna aplicada, o medicamento de un tratamiento',
      ex: vaccineNames[0] ?? 'Aftosa',
      note:
        vaccineNames.length > 0
          ? optionsNote(
              vaccineNames,
              'Requerida en Vacunación y Tratamiento. En una vacunación debe existir en Insumos con categoría Vacuna (no importan mayúsculas ni tildes). Vacunas registradas:',
            )
          : 'Requerida en Vacunación y Tratamiento. En una vacunación debe existir en Insumos con categoría Vacuna. Aún no hay vacunas registradas en Insumos',
    },
    {
      col: 'Aplicada',
      type: 'date',
      desc: 'Fecha del evento',
      ex: '2025-03-14',
      note: 'Solo YYYY-MM-DD. No puede ser futura',
    },
    {
      col: 'Sede',
      type: 'text',
      desc: 'Sede donde estaba el animal ese día',
      ex: '',
      exEmpty: 'Vacía: se toma del historial del animal',
      note: 'Vacía: TerraCore la toma del historial del animal. Informada, debe coincidir con él',
    },
    {
      col: 'Ubicación',
      type: 'text',
      desc: 'Ubicación (potrero, corral) donde estaba el animal ese día',
      ex: '',
      exEmpty: 'Vacía: se toma del historial del animal',
      note: 'Vacía: TerraCore la toma del historial del animal. Informada, debe pertenecer a la sede y coincidir con él',
    },
    {
      col: 'Próxima dosis',
      type: 'date',
      desc: 'Fecha programada de la próxima dosis',
      ex: '2026-03-14',
      note: 'Opcional. Solo YYYY-MM-DD',
    },
    {
      col: 'Dosis',
      type: 'number',
      desc: 'Cantidad aplicada',
      ex: '2',
      note: 'Requerida en Vacunación y Tratamiento. Solo números, máximo 3 decimales con coma, como 0,125',
    },
    {
      col: 'Unidad',
      type: 'option',
      desc: 'Unidad de la dosis',
      ex: 'ml',
      note: optionsNote(
        [...DOSE_UNITS],
        'Requerida en Vacunación y Tratamiento. Exactamente uno de (ml y cc son iguales):',
      ),
    },
    {
      col: 'Resultado',
      type: 'option',
      desc: 'Resultado de la dosis aplicada',
      ex: 'exitoso',
      note: optionsNote(
        VAC_RESULT_OPTIONS,
        'Requerido en Vacunación y Tratamiento. Exactamente uno de:',
      ),
    },
    {
      col: 'Próxima dosis aplicada',
      type: 'bool',
      desc: 'La próxima dosis ya se aplicó',
      ex: 'No',
      note: 'Sí o No. Vacío = No',
    },
    {
      col: 'Veterinario',
      type: 'option',
      desc: 'Veterinario responsable del evento',
      ex: '',
      exEmpty: 'Vacía: sin veterinario',
      note:
        vetNames.length > 0
          ? optionsNote(
              vetNames,
              'Opcional. Uno de los usuarios de tu finca (no importan mayúsculas ni tildes):',
            )
          : 'Opcional. Debe ser un usuario de tu finca',
    },
    moneySpec('Costo', 'Costo extra en COP (mano de obra u otros gastos)', '25000'),
    notesSpec('Observaciones del evento', 'Sin novedad'),
    {
      col: 'Lote',
      type: 'text',
      desc: 'Lote de la vacuna',
      ex: 'L-2025-03',
      note: 'Opcional. Máximo 100 caracteres',
    },
    {
      col: 'Hallazgos',
      type: 'text',
      desc: 'Lo que encontró la revisión',
      ex: '',
      exEmpty: 'Vacía: solo se llena en una Revisión',
      note: 'Requerido en Revisión',
    },
    {
      col: 'Estado nuevo',
      type: 'option',
      desc: 'Estado de salud que queda en el animal',
      ex: '',
      exEmpty: 'Vacía: solo se llena en un Cambio de estado',
      note: optionsNote(VAC_STATUS_OPTIONS, 'Requerido en Cambio de estado. Exactamente uno de:'),
    },
  ]
  return specs.map((s) => ({ ...s, required: required(s.col) }))
}
