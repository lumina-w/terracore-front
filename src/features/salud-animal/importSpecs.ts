import type { ImportColumnSpec } from '@/components/shared/importSpec'
import { moneySpec, notesSpec, optionsNote } from '@/components/shared/importCommon'
import { DOSE_UNITS } from './types'

/**
 * Columns of the vaccination import, in the order of the Historial table (Animal,
 * Vacuna, Aplicada, Próxima dosis, Dosis + Unidad, Dosis aplicada = Resultado), then
 * the ones the table does not show. Template, spec table and preview all use it.
 */
export const VAC_COLUMNS = [
  'Animal',
  'Vacuna',
  'Aplicada',
  'Próxima dosis',
  'Dosis',
  'Unidad',
  'Resultado',
  'Costo',
  'Próxima dosis aplicada',
  'Notas',
] as const

/** Columns that may be left empty (Próxima dosis aplicada: empty = No); every other one is required. */
export const VAC_OPTIONAL_COLS: string[] = ['Próxima dosis aplicada', 'Notas']

/** Accepted values of Resultado. A new record is never "pendiente". */
export const VAC_RESULT_OPTIONS = ['exitoso', 'reacción (también reaccion o reacción adversa)']

const required = (col: string) => !VAC_OPTIONAL_COLS.includes(col)

/** The spec table, with the vaccines registered in Insumos (category Vacuna) listed by name. */
export function vacImportSpecs(vaccineNames: string[]): ImportColumnSpec[] {
  const specs: Omit<ImportColumnSpec, 'required'>[] = [
    {
      col: 'Animal',
      type: 'text',
      desc: 'Código del animal ya registrado',
      ex: 'BOV-001',
      note: 'Debe existir en Animales',
    },
    {
      col: 'Vacuna',
      type: 'option',
      desc: 'Nombre de la vacuna aplicada',
      ex: vaccineNames[0] ?? 'Aftosa',
      note:
        vaccineNames.length > 0
          ? optionsNote(
              vaccineNames,
              'Debe existir en Insumos con categoría Vacuna (no importan mayúsculas ni tildes). Vacunas registradas:',
            )
          : 'Debe existir en Insumos con categoría Vacuna. Aún no hay vacunas registradas en Insumos',
    },
    {
      col: 'Aplicada',
      type: 'date',
      desc: 'Fecha en que se aplicó',
      ex: '2025-03-14',
      note: 'Solo YYYY-MM-DD. No puede ser futura',
    },
    {
      col: 'Próxima dosis',
      type: 'date',
      desc: 'Fecha de la próxima dosis o del vencimiento',
      ex: '2026-03-14',
      note: 'Solo YYYY-MM-DD',
    },
    {
      col: 'Dosis',
      type: 'number',
      desc: 'Cantidad aplicada',
      ex: '2',
      note: 'Solo números, máximo 3 decimales con coma o punto. No puede superar el stock de la vacuna en Insumos',
    },
    {
      col: 'Unidad',
      type: 'option',
      desc: 'Unidad de la dosis',
      ex: 'ml',
      note: optionsNote(
        [...DOSE_UNITS],
        'Exactamente uno de (si la vacuna en Insumos usa una de estas unidades, la misma; ml y cc son iguales):',
      ),
    },
    {
      col: 'Resultado',
      type: 'option',
      desc: 'Resultado de la dosis aplicada',
      ex: 'exitoso',
      note: optionsNote(VAC_RESULT_OPTIONS),
    },
    moneySpec('Costo', 'Costo del tratamiento en COP', '25000'),
    {
      col: 'Próxima dosis aplicada',
      type: 'bool',
      desc: 'La próxima dosis ya se aplicó',
      ex: 'No',
      note: 'Sí o No. Vacío = No',
    },
    notesSpec('Observaciones de la aplicación', 'Sin novedad'),
  ]
  return specs.map((s) => ({ ...s, required: required(s.col) }))
}
