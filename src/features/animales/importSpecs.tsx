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
import { deriveCsvOrder } from '@/lib/fieldOrder'
import { AVIAN_SPECIES, PURPOSES_BY_TYPE, PURPOSE_LABEL } from '@/features/produccion/catalog'
import { ANIMAL_NOTES_MAX, ANIMAL_PRICE_ZERO_HINT } from '@/features/animales/animalesCsv'
import { ANIMAL_SEXOS, EXIT_REASON_LABEL } from '@/features/animales/types'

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
 * Animales import columns that may be left empty: the shared Notas, plus
 * Especie (only birds take one), Madre, and the exit columns (only for animals
 * that left the herd). Every other column (including Sede) is required.
 */
export const ANIMAL_OPTIONAL_COLS = [
  'Notas del animal',
  'Especie',
  'Madre',
  'Motivo de baja',
  'Fecha de baja',
  'Valor de venta',
  'Nota de baja',
  'Estado de salud antes de la baja',
]

/**
 * Canonical order of Animales fields: shared by the table, the Add/Edit
 * modals and the CSV instructions/template/export.
 */
export const ANIMAL_FIELD_ORDER = [
  'id',
  'nombre',
  'salud',
  'tipo',
  'especie',
  'raza',
  'sexo',
  'finalidad',
  'peso',
  'edad',
  'nacimiento',
  'ubicacion',
  'sede',
  'madre',
  'purchase_price',
  'acquired_at',
  'notas',
  'created_at',
  'exit_reason',
  'exited_at',
  'sale_value',
  'exit_note',
  'health_before_exit',
  'acciones',
] as const

export type AnimalFieldKey = (typeof ANIMAL_FIELD_ORDER)[number]

const ANIMAL_CSV_BY_KEY: Partial<Record<AnimalFieldKey, string>> = {
  id: 'Identificador único',
  nombre: 'Nombre del animal',
  salud: 'Estado de salud',
  tipo: 'Tipo de animal',
  especie: 'Especie',
  raza: 'Raza',
  sexo: 'Sexo',
  finalidad: 'Finalidad productiva',
  peso: 'Peso',
  nacimiento: 'Fecha de nacimiento',
  ubicacion: 'Ubicación',
  sede: 'Sede',
  madre: 'Madre',
  purchase_price: 'Precio de adquisición',
  acquired_at: 'Fecha de adquisición',
  notas: 'Notas del animal',
  exit_reason: 'Motivo de baja',
  exited_at: 'Fecha de baja',
  sale_value: 'Valor de venta',
  exit_note: 'Nota de baja',
  health_before_exit: 'Estado de salud antes de la baja',
}

/**
 * The template, spec and preview columns, derived from `ANIMAL_FIELD_ORDER`.
 * The parser reads these names and also the older ones (Código, Ubicacion,
 * Precio_adq, Fecha_adq).
 */
export const ANIMAL_CSV_COLS: readonly string[] = deriveCsvOrder(
  ANIMAL_FIELD_ORDER,
  ANIMAL_CSV_BY_KEY,
)

/** The ID, Ubicación, Sede and Notas columns of Animales, described by the shared base. */
export function animalSharedColumns(facilityNames: readonly string[] = []): SharedImportColumns {
  return {
    id: {
      desc: 'Identificador único del animal. Su prefijo equivale al tipo de animal',
      ex: 'AVI-001',
      prefixes: ID_PREFIXES,
      matchCol: 'Tipo de animal',
    },
    location: {
      desc: 'Lugar dentro de la sede donde está el animal hoy',
      ex: 'Gallinero 1',
      examples: 'Potrero 1, Gallinero, Corral, etc.',
      context: [
        'Producción solo suma el animal a un lote de su misma sede y ubicación ese día',
        'Salud animal toma de aquí dónde estaba el animal en cada evento',
      ],
    },
    facility: { names: facilityNames, desc: 'Sede a la que pertenece el animal' },
    notes: {
      col: 'Notas del animal',
      desc: 'Observaciones sobre el animal',
      ex: 'Buena producción de huevos',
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
      col: 'Nombre del animal',
      type: 'text',
      desc: 'Nombre del animal',
      ex: 'Pinta',
      rule: textRule(255),
      context: [
        'Es el nombre con el que se enlaza el animal: la Madre de otro animal, Salud animal y los lotes de Producción',
        'Si dos animales se llaman igual, no se pueden enlazar por nombre',
      ],
    },
    {
      col: 'Tipo de animal',
      type: 'option',
      desc: 'Categoría del animal',
      ex: 'Avícola',
      rule: optionsRule(TIPOS),
      context: [
        'Decide el prefijo del ID, las razas, la especie y las finalidades que puede tener',
      ],
    },
    {
      col: 'Raza',
      type: 'option',
      desc: 'Raza o cruce',
      ex: 'Leghorn',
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
      col: 'Finalidad productiva',
      type: 'option',
      desc: 'Finalidades productivas del animal',
      ex: 'Huevos para consumo, Reproducción',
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
        rules: ['Solo las de su tipo', 'Al menos una'],
      },
      context: [
        'Decide en qué lotes de Producción puede entrar el animal: leche, huevos, carne o fibra',
      ],
    },
    {
      col: 'Madre',
      type: 'option',
      desc: 'Nombre de la madre, si nació en la finca',
      ex: 'Clueca',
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
      col: 'Fecha de nacimiento',
      type: 'date',
      desc: 'Fecha de nacimiento',
      ex: '2025-06-01',
      rule: dateRule(['No puede ser futura']),
    },
    {
      col: 'Peso',
      type: 'number',
      desc: 'Peso en kilogramos',
      ex: '2,10',
      rule: decimalRule(2, ['Rango: de 0 a 99999,99 kg']),
    },
    {
      ...moneySpec(
        'Precio de adquisición',
        'Precio de adquisición en pesos COP',
        '25000',
        ANIMAL_PRICE_ZERO_HINT,
      ),
      context: ['Finanzas lo cuenta como gasto "Compra de animales" en el mes de Fecha adq.'],
    },
    {
      col: 'Fecha de adquisición',
      type: 'date',
      desc: 'Fecha en que el animal entró al hato',
      ex: '2025-07-01',
      rule: dateRule([
        'No puede ser futura',
        'No puede ser anterior al nacimiento',
        'Si nació en la finca, usa su fecha de nacimiento',
      ]),
      context: ['Es el mes en que Finanzas cuenta el Precio adq. como gasto'],
    },
    {
      col: 'Estado de salud',
      type: 'option',
      desc: 'Estado de salud actual',
      ex: 'Saludable',
      rule: optionsRule(SALUDES, [
        'Se acepta con guion bajo: En_tratamiento',
        'Fallecido no se importa: la muerte se registra con Dar de baja → Muerte',
      ]),
    },
    {
      col: 'Motivo de baja',
      type: 'option',
      desc: 'Por qué el animal salió del hato',
      ex: 'Venta',
      exEmpty: 'Vacía: el animal sigue en el hato',
      rule: optionsRule(Object.values(EXIT_REASON_LABEL), [
        'Vacía si el animal sigue en el hato',
        'Con un motivo, se importa dado de baja',
      ]),
      context: ['Si el motivo es Muerte, el estado de salud pasa a Fallecido'],
    },
    {
      col: 'Fecha de baja',
      type: 'date',
      desc: 'Fecha en que el animal salió del hato',
      ex: '2026-05-10',
      exEmpty: 'Vacía: solo con Motivo baja',
      rule: dateRule([
        'Obligatoria si hay Motivo baja',
        'No puede ser futura ni anterior a Fecha adq.',
        'Vacía si el animal sigue en el hato',
      ]),
    },
    {
      ...moneySpec(
        'Valor de venta',
        'Valor de la venta en pesos COP',
        '30000',
        'Escribe 0 si no fue venta',
      ),
      exEmpty: 'Vacía: solo con Motivo baja',
      rule: decimalRule(
        2,
        ['Rango: desde 0'],
        [
          'Obligatoria si hay Motivo baja',
          'Debe ser 0 si el motivo no es Venta',
          'Vacía si el animal sigue en el hato',
        ],
      ),
      context: [
        'Finanzas lo cuenta como ingreso en el mes de Fecha baja cuando el motivo es Venta',
      ],
    },
    {
      col: 'Nota de baja',
      type: 'text',
      desc: 'Observación o motivo detallado de la baja',
      ex: 'Venta por renovación del lote',
      exEmpty: 'Vacía: solo con Motivo baja',
      rule: textRule(ANIMAL_NOTES_MAX, [
        'Obligatoria si hay Motivo baja',
        'Vacía si el animal sigue en el hato',
      ]),
    },
    {
      col: 'Estado de salud antes de la baja',
      type: 'option',
      desc: 'Estado de salud que tenía antes de la baja',
      ex: 'Saludable',
      exEmpty: 'Vacía: solo con Motivo baja',
      rule: optionsRule(SALUDES, [
        'Opcional si hay Motivo baja',
        'Vacía si el animal sigue en el hato',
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
