import type { ImportColumnSpec } from '@/components/shared/importSpec'
import { RuleList } from '@/components/shared/RuleList'
import {
  facilitySpec,
  idSpec,
  moneySpec,
  notesSpec,
  optionsNote,
} from '@/components/shared/importCommon'
import { CROP_NOTE_MAX, CROP_OPTIONAL_COLS } from './cultivosCsv'
import {
  CROP_STATUSES,
  CROP_STATUS_LABEL,
  CROP_TYPES,
  CROP_TYPE_EXAMPLES,
  CROP_TYPE_LABEL,
  CROP_TYPE_PREFIX,
} from './types'

/** The import guide: one row per column of `CSV_HEADERS`, same order. */
export function cropImportSpecs(facilityNames: string[] = []): ImportColumnSpec[] {
  const specs: Omit<ImportColumnSpec, 'required'>[] = [
    idSpec({
      desc: 'Identificador único del cultivo. Su prefijo equivale al tipo de cultivo',
      ex: 'FRU-001',
      prefixes: CROP_TYPES.map((t) => [CROP_TYPE_PREFIX[t], CROP_TYPE_LABEL[t]] as const),
      matchCol: 'Tipo',
    }),
    {
      col: 'Nombre',
      type: 'text',
      desc: 'Nombre del cultivo, en texto libre',
      ex: 'Plátano',
      note: 'Máximo 100 caracteres',
    },
    {
      col: 'Tipo',
      type: 'option',
      desc: 'Categoría del cultivo',
      ex: CROP_TYPE_LABEL.frutales,
      note: (
        <RuleList
          lead="Exactamente uno de (se aceptan sin tilde):"
          items={CROP_TYPES.map((t) => (
            <>
              <strong>{CROP_TYPE_LABEL[t]}:</strong> {CROP_TYPE_EXAMPLES[t]}
            </>
          ))}
        />
      ),
    },
    {
      col: 'Variedad',
      type: 'text',
      desc: 'Variedad sembrada',
      ex: 'Hartón',
      note: 'Máximo 100 caracteres',
    },
    {
      col: 'Siembra',
      type: 'date',
      desc: 'Fecha de siembra',
      ex: '2026-01-15',
      note: 'Solo YYYY-MM-DD, no DD/MM/YYYY ni otro formato. No puede ser futura',
    },
    {
      col: 'Hectareas',
      type: 'number',
      desc: 'Área sembrada en hectáreas',
      ex: '2.50',
      note: 'Número mayor a 0, punto para decimales (hasta 2), sin unidades ni texto',
    },
    moneySpec('CostoSiembra', 'Costo de la siembra en COP', '450000'),
    moneySpec('CostoMantenimiento', 'Costo del ciclo o mantenimiento en COP', '120000'),
    {
      col: 'Estado',
      type: 'option',
      desc: 'Estado del cultivo',
      ex: CROP_STATUS_LABEL.activo,
      note: optionsNote(
        CROP_STATUSES.map((s) => CROP_STATUS_LABEL[s]),
        'Uno de (vacío = Activo):',
      ),
    },
    {
      col: 'Ubicación',
      type: 'text',
      desc: 'Lugar dentro de la sede donde está el cultivo',
      ex: 'Lote 3',
      note: 'Texto libre, máximo 100 caracteres: una misma sede puede tener Lote 3, Ladera norte, Vivero, etc.',
    },
    facilitySpec(facilityNames, 'Sede a la que pertenece el cultivo'),
    notesSpec('Observaciones del cultivo', 'Lote de la ladera norte', CROP_NOTE_MAX),
  ]
  return specs.map((s) => ({ ...s, required: !CROP_OPTIONAL_COLS.includes(s.col) }))
}

/** The spec table with no facility list, for callers that do not know the facilities. */
export const CROP_CSV_SPECS: ImportColumnSpec[] = cropImportSpecs()
