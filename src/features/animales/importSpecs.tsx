import type { ImportColumnSpec } from '@/components/shared/importSpec'
import { RuleList } from '@/components/shared/RuleList'
import {
  facilitySpec,
  idSpec,
  moneySpec,
  notesSpec,
  optionsNote,
} from '@/components/shared/importCommon'
import { ANIMAL_NOTES_MAX } from './animalesCsv'
import { ANIMAL_SEXOS } from './types'

const ID_PREFIXES: [string, string][] = [
  ['BOV', 'Bovino'],
  ['POR', 'Porcino'],
  ['OVI', 'Ovino'],
  ['CAP', 'Caprino'],
  ['EQU', 'Equino'],
  ['AVI', 'Avícola'],
  ['OTR', 'Otro'],
]

/**
 * Animales import columns that may be left empty: Notas, and Sede (empty uses
 * the facility on screen). Every other column is required, and the spec table
 * is built from this list.
 */
export const ANIMAL_OPTIONAL_COLS = ['Sede', 'Notas']

/**
 * The template, spec and preview columns, in the order of the Animales table (Fecha adq.
 * sits next to Precio adq.: the table has no column for it). The parser reads these
 * names and also the older ones (Código, Ubicacion, Precio_adq, Fecha_adq).
 */
export const ANIMAL_CSV_COLS = [
  'ID',
  'Nombre',
  'Tipo',
  'Especie',
  'Raza',
  'Sexo',
  'Finalidad',
  'Peso',
  'Ubicación',
  'Sede',
  'Salud',
  'Nacimiento',
  'Madre',
  'Precio adq.',
  'Fecha adq.',
  'Notas',
] as const

export function animalImportSpecs(
  TIPOS: string[],
  SALUDES: string[],
  RAZAS_BY_TIPO: Record<string, string[]>,
  facilityNames: string[] = [],
): ImportColumnSpec[] {
  const specs: Omit<ImportColumnSpec, 'required'>[] = [
    idSpec({
      desc: 'Identificador único del animal. Su prefijo equivale al tipo de animal',
      ex: 'BOV-001',
      prefixes: ID_PREFIXES,
      matchCol: 'Tipo',
    }),
    { col: 'Nombre', type: 'text', desc: 'Nombre del animal', ex: 'Lola', note: null },
    {
      col: 'Tipo',
      type: 'option',
      desc: 'Categoría del animal',
      ex: TIPOS[0],
      note: optionsNote(TIPOS),
    },
    {
      col: 'Raza',
      type: 'option',
      desc: 'Raza o cruce',
      ex: 'Holstein',
      note: (
        <RuleList
          lead="Una de la lista de su tipo:"
          items={[
            ...Object.entries(RAZAS_BY_TIPO)
              .filter(([, rs]) => rs.length > 0)
              .map(([tipo, rs]) => (
                <>
                  <strong>{tipo}:</strong> {rs.join(', ')}
                </>
              )),
            ...('Otro' in RAZAS_BY_TIPO
              ? [
                  <>
                    <strong>Otro:</strong> texto libre (escribe la raza o el cruce). Es la única
                    opción de texto libre.
                  </>,
                ]
              : []),
          ]}
        />
      ),
    },
    {
      col: 'Sexo',
      type: 'option',
      desc: 'Sexo del animal',
      ex: 'Hembra',
      note: optionsNote([...ANIMAL_SEXOS]),
    },
    {
      col: 'Especie',
      type: 'text',
      desc: 'Especie dentro del tipo; obligatoria en aves',
      ex: 'Gallina',
      note: 'En aves: Gallina, Codorniz, Pato, Pavo o Ganso. Vacía en los demás tipos',
    },
    {
      col: 'Finalidad',
      type: 'text',
      desc: 'Finalidades productivas, separadas por coma',
      ex: 'Leche, Reproducción',
      note: 'Leche, Huevos para consumo, Huevos fértiles, Reproducción, Carne o Fibra. Decide en qué lotes de producción puede aparecer. Puede ir vacía',
    },
    {
      col: 'Madre',
      type: 'text',
      desc: 'ID de la madre, si nació en la finca',
      ex: 'BOV-001',
      note: 'Debe existir en Animales o en el mismo archivo antes de la fila. Puede ir vacía',
    },
    {
      col: 'Nacimiento',
      type: 'date',
      desc: 'Fecha de nacimiento',
      ex: '2024-03-21',
      note: 'Solo YYYY-MM-DD, no DD/MM/YYYY ni otro formato',
    },
    {
      col: 'Peso',
      type: 'number',
      desc: 'Peso en kilogramos',
      ex: '445.50',
      note: 'Solo números: punto para decimales, sin unidades ni texto',
    },
    moneySpec('Precio adq.', 'Precio de adquisición en pesos COP', '5000000'),
    {
      col: 'Fecha adq.',
      type: 'date',
      desc: 'Fecha en que el animal entró al hato',
      ex: '2024-04-01',
      note: 'YYYY-MM-DD. No puede ser futura ni anterior al nacimiento',
    },
    {
      col: 'Salud',
      type: 'option',
      desc: 'Estado de salud actual',
      ex: 'Saludable',
      note: optionsNote([...SALUDES, 'Guion bajo aceptado: En_tratamiento']),
    },
    {
      col: 'Ubicación',
      type: 'text',
      desc: 'Lugar dentro de la sede donde está el animal',
      ex: 'Potrero 1',
      note: 'Texto libre: una misma sede puede tener Potrero 1, Gallinero, Corral, etc.',
    },
    facilitySpec(facilityNames, 'Sede a la que pertenece el animal'),
    notesSpec('Observaciones sobre el animal', 'Buena producción de leche', ANIMAL_NOTES_MAX),
  ]
  const order = (col: string) => (ANIMAL_CSV_COLS as readonly string[]).indexOf(col)
  return specs
    .sort((a, b) => order(a.col) - order(b.col))
    .map((s) => ({ ...s, required: !ANIMAL_OPTIONAL_COLS.includes(s.col) }))
}
