import type { ImportColumnSpec } from '@/components/shared/importSpec'
import {
  buildImportSpecs,
  dateRule,
  decimalRule,
  moneySpec,
  optionsRule,
  textRule,
  type SharedImportColumns,
} from '@/components/shared/importCommon'
import { TYPE_INFO, typeOfCrop } from '@/features/produccion/catalog'
import {
  CLOSE_NOTE_MAX,
  CROP_LOCATION_MAX,
  CROP_NOTE_MAX,
  CROP_OPTIONAL_COLS,
  CSV_HEADERS,
} from '@/features/cultivos/cultivosCsv'
import {
  CLOSE_REASONS,
  CLOSE_REASON_LABEL,
  CROP_STATUSES,
  CROP_STATUS_LABEL,
  CROP_TYPES,
  CROP_TYPE_EXAMPLES,
  CROP_TYPE_LABEL,
  CROP_TYPE_PREFIX,
  LOSS_CAUSES,
  LOSS_CAUSE_LABEL,
} from '@/features/cultivos/types'

/** The ID, Ubicación, Sede and Notas columns of Cultivos, described by the shared base. */
export function cropSharedColumns(facilityNames: readonly string[] = []): SharedImportColumns {
  return {
    id: {
      desc: 'Identificador único del cultivo. Su prefijo equivale al tipo de cultivo',
      ex: 'FRU-001',
      prefixes: CROP_TYPES.map((t) => [CROP_TYPE_PREFIX[t], CROP_TYPE_LABEL[t]] as const),
      matchCol: 'Tipo de cultivo',
      context: ['Es el ID que usa la columna Ciclo de un lote agrícola en Producción'],
    },
    location: {
      desc: 'Lugar dentro de la sede donde está el cultivo',
      ex: 'Lote 3',
      examples: 'Lote 3, Ladera norte, Vivero, etc.',
      max: CROP_LOCATION_MAX,
      context: ['Los lotes de Producción de este ciclo toman su sede y esta ubicación'],
    },
    facility: { names: facilityNames, desc: 'Sede a la que pertenece el cultivo' },
    notes: {
      col: 'Notas del cultivo',
      desc: 'Observaciones del cultivo',
      ex: 'Lote de la ladera norte',
      max: CROP_NOTE_MAX,
    },
  }
}

/** The columns only Cultivos has; `cropSharedColumns` adds the shared ones. */
export function cropOwnSpecs(): ImportColumnSpec[] {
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
    {
      col: 'Nombre del cultivo',
      type: 'text',
      desc: 'Nombre del cultivo',
      ex: 'Plátano',
      rule: textRule(100),
    },
    {
      col: 'Tipo de cultivo',
      type: 'option',
      desc: 'Categoría del cultivo',
      ex: CROP_TYPE_LABEL.frutales,
      rule: optionsRule(
        CROP_TYPES.map((t) => (
          <>
            <strong>{CROP_TYPE_LABEL[t]}:</strong> {CROP_TYPE_EXAMPLES[t]}
          </>
        )),
        ['Se acepta sin tilde'],
      ),
      context: [
        'Decide el prefijo del ID',
        <>
          Decide qué lotes de Producción puede dar el ciclo:
          <ul className="m-0 list-[circle] pl-4">
            {CROP_TYPES.filter((t) => typeOfCrop(t) !== 'otro').map((t) => (
              <li key={t}>
                {CROP_TYPE_LABEL[t]}: lotes de {TYPE_INFO[typeOfCrop(t)].label}
              </li>
            ))}
          </ul>
        </>,
      ],
    },
    {
      col: 'Variedad',
      type: 'text',
      desc: 'Variedad sembrada',
      ex: 'Hartón',
      rule: textRule(100),
    },
    {
      col: 'Fecha de siembra',
      type: 'date',
      desc: 'Fecha de siembra',
      ex: '2026-01-15',
      rule: dateRule(['No puede ser futura']),
      context: [
        'Abre el ciclo del cultivo',
        'Es el mes en que Finanzas cuenta los dos costos como gasto',
      ],
    },
    {
      col: 'Área sembrada',
      type: 'number',
      desc: 'Área sembrada en hectáreas',
      ex: '2,50',
      rule: decimalRule(2, ['Rango: mayor que 0']),

      context: ['Las pérdidas parciales se descuentan de esta área'],
    },
    {
      ...moneySpec('Costo de siembra', 'Costo de la siembra en COP', '450000'),
      context: ['Finanzas lo cuenta como gasto "Cultivos" en el mes de Siembra'],
    },
    {
      ...moneySpec('Costo de mantenimiento', 'Costo del ciclo o mantenimiento en COP', '120000'),
      context: [
        'Finanzas lo cuenta como gasto "Cultivos" en el mes de Siembra',
        'La rentabilidad del cultivo lo resta',
      ],
    },
    {
      col: 'Estado',
      type: 'option',
      desc: 'Estado actual del cultivo',
      ex: CROP_STATUS_LABEL.activo,
      rule: optionsRule(
        CROP_STATUSES.map((s) => CROP_STATUS_LABEL[s]),
        [
          'Vacío: inicia como Activo (o se deriva de MotivoCierre si el ciclo está cerrado)',
          'Si hay MotivoCierre, debe coincidir con el estado de ese motivo',
        ],
      ),
    },
    {
      col: 'Motivo de cierre',
      type: 'option',
      desc: 'Por qué se cerró el ciclo',
      ex: 'Renovación o erradicación',
      rule: optionsRule(
        CLOSE_REASONS.map((r) => CLOSE_REASON_LABEL[r]),
        ['Vacío: el ciclo se importa abierto', 'Con un motivo, el ciclo se importa cerrado'],
      ),
      context: [
        'Un ciclo cerrado no recibe lotes de Producción con fecha posterior al cierre',
        'Define automáticamente el Estado del cultivo al cerrarlo',
      ],
    },
    {
      col: 'Fecha de cierre',
      type: 'date',
      desc: 'Día en que se cerró el ciclo',
      ex: '2026-04-30',
      rule: dateRule([
        'Obligatoria si hay MotivoCierre',
        'No puede ser futura ni anterior a la siembra',
        'Vacía en un ciclo abierto',
      ]),
    },
    {
      col: 'Causa de pérdida',
      type: 'option',
      desc: 'Causa de una pérdida total',
      ex: 'Plaga o enfermedad',
      exEmpty: 'Vacía: solo se llena cuando el motivo es Pérdida total',
      rule: optionsRule(
        LOSS_CAUSES.map((c) => LOSS_CAUSE_LABEL[c]),
        ['Obligatoria si el motivo es Pérdida total', 'Vacía con cualquier otro motivo'],
      ),
    },
    {
      col: 'Nota de cierre',
      type: 'text',
      desc: 'Nota del cierre del ciclo',
      ex: 'Se renovó el lote',
      rule: textRule(CLOSE_NOTE_MAX, [
        'Obligatoria si el motivo es Otro',
        'Puede ir vacía con los demás motivos',
      ]),
    },
    {
      col: 'Área perdida',
      type: 'text',
      desc: 'Pérdidas de una parte del área, cada una con su fecha, área, causa y nota',
      ex: '2026-03-02|0,25|Plaga o enfermedad|Sigatoka en la orilla',
      rule: {
        format: 'YYYY-MM-DD|0,00|Causa|Nota',
        values: [
          'Fecha: YYYY-MM-DD',
          'Área perdida: 0,00, mayor que 0',
          <>
            Causa, una de:
            <ul className="m-0 list-[circle] pl-4">
              {LOSS_CAUSES.map((c) => (
                <li key={c}>{LOSS_CAUSE_LABEL[c]}</li>
              ))}
            </ul>
          </>,
          `Nota: texto libre, hasta ${CLOSE_NOTE_MAX} caracteres, puede ir vacía`,
        ],
        rules: [
          'Varias pérdidas se separan con punto y coma (;)',
          'Ninguna puede ser futura ni anterior a la siembra',
          'Entre todas deben sumar menos que las Hectareas',
          'Puede ir vacía',
        ],
      },
      context: ['El área activa del cultivo es Hectareas menos estas pérdidas'],
    },
  ]
  return specs.map((s) => ({ ...s, required: !CROP_OPTIONAL_COLS.includes(s.col) }))
}

/** The import guide: one row per column of `CSV_HEADERS`, same order. */
export function cropImportSpecs(facilityNames: string[] = []): ImportColumnSpec[] {
  return buildImportSpecs(CSV_HEADERS, cropOwnSpecs(), cropSharedColumns(facilityNames))
}

/** The spec table with no facility list, for callers that do not know the facilities. */
export const CROP_CSV_SPECS: ImportColumnSpec[] = cropImportSpecs()
