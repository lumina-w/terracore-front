import type { ImportColumnSpec } from '@/components/shared/importSpec'
import { RuleList } from '@/components/shared/RuleList'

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
 * The template and spec columns, in the order of the Animales table (Fecha adq.
 * sits next to Precio adq.: the table has no column for it). The parser reads
 * these names and also the older ones (Ubicacion, Precio_adq, Fecha_adq).
 */
export const ANIMAL_CSV_COLS = [
  'ID',
  'Nombre',
  'Tipo',
  'Raza',
  'Nacimiento',
  'Peso',
  'Precio adq.',
  'Fecha adq.',
  'Salud',
  'Ubicación',
  'Sede',
  'Notas',
] as const

/** A CSV header as the parser compares it: no case, accents, dots or spaces. */
export function normalizeAnimalHeader(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\./g, '')
    .trim()
    .replace(/\s+/g, '_')
}

export function animalImportSpecs(
  TIPOS: string[],
  SALUDES: string[],
  RAZAS_BY_TIPO: Record<string, string[]>,
  facilityNames: string[] = [],
): ImportColumnSpec[] {
  const specs: Omit<ImportColumnSpec, 'required'>[] = [
    {
      col: 'ID',
      type: 'id',
      desc: 'Identificador único del animal. Su prefijo equivale al tipo de animal',
      ex: 'BOV-001',
      note: (
        <RuleList
          items={[
            <>
              Formato exacto: <span className="font-mono font-bold">PREFIJO-NNN</span> (3 dígitos)
            </>,
            <>
              Prefijo por tipo:
              <ul className="m-0 list-[circle] pl-4">
                {ID_PREFIXES.map(([prefix, tipo]) => (
                  <li key={prefix}>
                    <span className="font-mono">{prefix}</span>: {tipo}
                  </li>
                ))}
              </ul>
            </>,
            'El prefijo debe coincidir con la columna Tipo',
            'Único e irrepetible en el sistema',
          ]}
        />
      ),
    },
    { col: 'Nombre', type: 'text', desc: 'Nombre del animal', ex: 'Lola', note: null },
    {
      col: 'Tipo',
      type: 'option',
      desc: 'Categoría del animal',
      ex: TIPOS[0],
      note: <RuleList lead="Exactamente uno de:" items={TIPOS} />,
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
    {
      col: 'Precio adq.',
      type: 'number',
      desc: 'Precio de adquisición en pesos COP',
      ex: '5000000',
      note: 'Número entero, sin puntos, comas, decimales ni $',
    },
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
      note: (
        <RuleList
          lead="Exactamente uno de:"
          items={[...SALUDES, 'Guion bajo aceptado: En_tratamiento']}
        />
      ),
    },
    {
      col: 'Ubicación',
      type: 'text',
      desc: 'Lugar dentro de la sede donde está el animal',
      ex: 'Potrero 1',
      note: 'Texto libre: una misma sede puede tener Potrero 1, Gallinero, Corral, etc.',
    },
    {
      col: 'Sede',
      type: 'option',
      desc: 'Sede a la que pertenece el animal',
      ex: facilityNames[0] ?? 'Finca principal',
      note: (
        <RuleList
          items={[
            'Exactamente el nombre de una de las sedes registradas en el sistema, no texto libre',
            ...(facilityNames.length > 0
              ? [
                  <>
                    Sedes registradas:
                    <ul className="m-0 list-[circle] pl-4">
                      {facilityNames.map((name) => (
                        <li key={name}>{name}</li>
                      ))}
                    </ul>
                  </>,
                ]
              : []),
            'Si dejas este campo vacío se usará la sede activa. Si tienes más de una sede, debes llenar este campo',
          ]}
        />
      ),
    },
    {
      col: 'Notas',
      type: 'text',
      desc: 'Observaciones sobre el animal',
      ex: 'Buena producción de leche',
      note: null,
    },
  ]
  return specs.map((s) => ({ ...s, required: !ANIMAL_OPTIONAL_COLS.includes(s.col) }))
}
