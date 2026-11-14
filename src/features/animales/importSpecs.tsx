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
import { AVIAN_SPECIES, PURPOSES_BY_TYPE, PURPOSE_LABEL } from '@/features/produccion/catalog'
import { ANIMAL_NOTES_MAX, ANIMAL_PRICE_ZERO_HINT } from './animalesCsv'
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
 * Animales import columns that may be left empty: the shared Sede and Notas, plus
 * Especie (only birds take one), Finalidad and Madre. Every other column is required.
 */
export const ANIMAL_OPTIONAL_COLS = ['Sede', 'Notas', 'Especie', 'Finalidad', 'Madre']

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

/** The ID, Ubicación, Sede and Notas columns of Animales, described by the shared base. */
export function animalSharedColumns(facilityNames: readonly string[] = []): SharedImportColumns {
  return {
    id: {
      desc: 'Identificador único del animal. Su prefijo equivale al tipo de animal',
      ex: 'BOV-001',
      prefixes: ID_PREFIXES,
      matchCol: 'Tipo',
    },
    location: {
      desc: 'Lugar dentro de la sede donde está el animal hoy',
      ex: 'Potrero 1',
      examples: 'Potrero 1, Gallinero, Corral, etc.',
      context: [
        'Producción solo suma el animal a un lote de su misma sede y ubicación ese día',
        'Salud animal toma de aquí dónde estaba el animal en cada evento',
      ],
    },
    facility: { names: facilityNames, desc: 'Sede a la que pertenece el animal' },
    notes: {
      desc: 'Observaciones sobre el animal',
      ex: 'Buena producción de leche',
      max: ANIMAL_NOTES_MAX,
    },
  }
}

const label = (key: string) => PURPOSE_LABEL[key as keyof typeof PURPOSE_LABEL] ?? key

/** The purposes the form offers for a type label ("Avícola" -> avicola). */
export const purposesOf = (tipo: string): string[] =>
  PURPOSES_BY_TYPE[tipo.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()] ?? []

/** The columns only Animales has; `animalSharedColumns` adds the shared ones. */
export function animalOwnSpecs(
  TIPOS: string[],
  SALUDES: string[],
  RAZAS_BY_TIPO: Record<string, string[]>,
): ImportColumnSpec[] {
  const specs: Omit<ImportColumnSpec, 'required'>[] = [
    {
      col: 'Nombre',
      type: 'text',
      desc: 'Nombre del animal',
      ex: 'Lola',
      rule: textRule(255),
      context: [
        'Es el nombre con el que se enlaza el animal: la Madre de otro animal, Salud animal y los lotes de Producción',
        'Si dos animales se llaman igual, no se pueden enlazar por nombre',
      ],
    },
    {
      col: 'Tipo',
      type: 'option',
      desc: 'Categoría del animal',
      ex: TIPOS[0],
      rule: optionsRule(TIPOS),
      context: [
        'Decide el prefijo del ID, las razas, la especie y las finalidades que puede tener',
      ],
    },
    {
      col: 'Raza',
      type: 'option',
      desc: 'Raza o cruce',
      ex: 'Holstein',
      rule: optionsRule(
        [
          ...Object.entries(RAZAS_BY_TIPO)
            .filter(([, rs]) => rs.length > 0)
            .map(([tipo, rs]) => (
              <>
                <strong>{tipo}:</strong>
                <ul className="m-0 list-[circle] pl-4">
                  {rs.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </>
            )),
          ...('Otro' in RAZAS_BY_TIPO
            ? [
                <>
                  <strong>Otro:</strong> texto libre, hasta 100 caracteres
                </>,
              ]
            : []),
        ],
        ['Una de la lista de su tipo', 'Otro es el único tipo con raza en texto libre'],
      ),
    },
    {
      col: 'Sexo',
      type: 'option',
      desc: 'Sexo del animal',
      ex: 'Hembra',
      rule: optionsRule([...ANIMAL_SEXOS]),
      context: ['Solo una hembra puede ser la Madre de otro animal'],
    },
    {
      col: 'Especie',
      type: 'option',
      desc: 'Especie dentro del tipo; obligatoria en aves',
      ex: 'Gallina',
      rule: optionsRule(
        [...AVIAN_SPECIES],
        [
          'Obligatoria en Avícola',
          'Vacía en los demás tipos: el tipo ya es la especie',
          'Si un tipo que no es Avícola trae especie, se ignora',
        ],
      ),
    },
    {
      col: 'Finalidad',
      type: 'option',
      desc: 'Finalidades productivas del animal',
      ex: 'Leche, Reproducción',
      rule: {
        format: 'Opciones de la lista, separadas por coma',
        values: TIPOS.filter((tipo) => purposesOf(tipo).length > 0).map((tipo) => (
          <>
            <strong>{tipo}:</strong>
            <ul className="m-0 list-[circle] pl-4">
              {purposesOf(tipo).map((k) => (
                <li key={k}>{label(k)}</li>
              ))}
            </ul>
          </>
        )),
        rules: ['Solo las de su tipo', 'Puede ir vacía'],
      },
      context: [
        'Decide en qué lotes de Producción puede entrar el animal: leche, huevos, carne o fibra',
      ],
    },
    {
      col: 'Madre',
      type: 'option',
      desc: 'Nombre de la madre, si nació en la finca',
      ex: 'Rosa',
      rule: {
        format: 'nombre_animal',
        values: [
          'El nombre de un animal registrado en Animales',
          'O el nombre de un animal de una fila anterior del mismo archivo',
        ],
        rules: [
          'Conexión interna: el sistema valida el nombre y lo enlaza con el animal registrado',
          'El nombre debe ser único: si dos animales se llaman igual, cambia el nombre de uno',
          'Debe ser hembra',
          'Del mismo tipo que la cría',
          'Debe haber nacido antes que la cría',
          'En el formulario se elige de la lista',
          'Puede ir vacía',
        ],
      },
    },
    {
      col: 'Nacimiento',
      type: 'date',
      desc: 'Fecha de nacimiento',
      ex: '2024-03-21',
      rule: dateRule(['No puede ser futura']),
    },
    {
      col: 'Peso',
      type: 'number',
      desc: 'Peso en kilogramos',
      ex: '445,50',
      rule: decimalRule(2, ['Rango: de 0 a 99999,99 kg']),
    },
    {
      ...moneySpec(
        'Precio adq.',
        'Precio de adquisición en pesos COP',
        '5000000',
        ANIMAL_PRICE_ZERO_HINT,
      ),
      context: ['Finanzas lo cuenta como gasto "Compra de animales" en el mes de Fecha adq.'],
    },
    {
      col: 'Fecha adq.',
      type: 'date',
      desc: 'Fecha en que el animal entró al hato',
      ex: '2024-04-01',
      rule: dateRule([
        'No puede ser futura',
        'No puede ser anterior al nacimiento',
        'Si nació en la finca, usa su fecha de nacimiento',
      ]),
      context: ['Es el mes en que Finanzas cuenta el Precio adq. como gasto'],
    },
    {
      col: 'Salud',
      type: 'option',
      desc: 'Estado de salud actual',
      ex: 'Saludable',
      rule: optionsRule(SALUDES, [
        'Se acepta con guion bajo: En_tratamiento',
        'Fallecido no se importa: la muerte se registra con Dar de baja → Muerte',
      ]),
    },
  ]
  return specs.map((s) => ({ ...s, required: !ANIMAL_OPTIONAL_COLS.includes(s.col) }))
}

/** Every column of the Animales import, shared and own, in the order of `ANIMAL_CSV_COLS`. */
export function animalImportSpecs(
  TIPOS: string[],
  SALUDES: string[],
  RAZAS_BY_TIPO: Record<string, string[]>,
  facilityNames: string[] = [],
): ImportColumnSpec[] {
  return buildImportSpecs(
    ANIMAL_CSV_COLS,
    animalOwnSpecs(TIPOS, SALUDES, RAZAS_BY_TIPO),
    animalSharedColumns(facilityNames),
  )
}
