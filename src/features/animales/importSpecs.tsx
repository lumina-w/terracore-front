import type { ImportColumnSpec } from '@/components/shared/importSpec'

/**
 * Animales import columns that may be left empty: the code (the system assigns
 * it), Notas and Sede (empty uses the facility on screen). Every other column is
 * required, and the spec table is built from this list.
 */
export const ANIMAL_OPTIONAL_COLS = ['ID', 'Notas', 'Sede']

export function animalImportSpecs(
  TIPOS: string[],
  SALUDES: string[],
  RAZAS_BY_TIPO: Record<string, string[]>,
): ImportColumnSpec[] {
  return [
    {
      col: 'ID',
      required: !ANIMAL_OPTIONAL_COLS.includes('ID'),
      type: 'text' as const,
      desc: 'Identificador único del animal',
      ex: 'BOV-001',
      note: (
        <span className="text-xs leading-snug">
          <span className="block">
            Formato exacto: <span className="font-mono font-bold">PREFIJO-NNN</span> (3 dígitos).
            Dejar en blanco = sistema lo genera automáticamente.
          </span>
          <span className="block mt-0.5">
            Prefijos por tipo: <span className="font-mono">BOV</span>·Bovino ·{' '}
            <span className="font-mono">POR</span>·Porcino · <span className="font-mono">OVI</span>
            ·Ovino · <span className="font-mono">CAP</span>·Caprino ·{' '}
            <span className="font-mono">EQU</span>·Equino · <span className="font-mono">AVI</span>
            ·Avícola · <span className="font-mono">OTR</span>·Otro
          </span>
          <span className="block mt-0.5">
            El prefijo debe coincidir con la columna Tipo. Único e irrepetible en el sistema.
          </span>
        </span>
      ),
    },
    {
      col: 'Nombre',
      required: !ANIMAL_OPTIONAL_COLS.includes('Nombre'),
      type: 'text' as const,
      desc: 'Nombre del animal',
      ex: 'Lola',
      note: null,
    },
    {
      col: 'Tipo',
      required: !ANIMAL_OPTIONAL_COLS.includes('Tipo'),
      type: 'option' as const,
      desc: 'Categoría del animal',
      ex: TIPOS[0],
      note: `Exactamente uno de: ${TIPOS.join(', ')}`,
    },
    {
      col: 'Raza',
      required: !ANIMAL_OPTIONAL_COLS.includes('Raza'),
      type: 'text' as const,
      desc: 'Raza o cruza',
      ex: 'Holstein',
      note: (
        <span className="text-xs leading-snug">
          {Object.entries(RAZAS_BY_TIPO)
            .filter(([, rs]) => rs.length > 0)
            .map(([tipo, rs]) => (
              <span key={tipo} className="block">
                <strong>{tipo}:</strong> {rs.join(', ')}
              </span>
            ))}
        </span>
      ),
    },
    {
      col: 'Nacimiento',
      required: !ANIMAL_OPTIONAL_COLS.includes('Nacimiento'),
      type: 'date' as const,
      desc: 'Fecha de nacimiento',
      ex: '2024-03-21',
      note: 'Solo YYYY-MM-DD — no DD/MM/YYYY ni otro formato',
    },
    {
      col: 'Peso',
      required: !ANIMAL_OPTIONAL_COLS.includes('Peso'),
      type: 'number' as const,
      desc: 'Peso en kilogramos',
      ex: '445.50',
      note: 'Solo números, con máximo 2 decimales (445,5 o 445.5), sin unidades ni texto',
    },
    {
      col: 'Salud',
      required: !ANIMAL_OPTIONAL_COLS.includes('Salud'),
      type: 'option' as const,
      desc: 'Estado de salud actual',
      ex: 'Saludable',
      note: `Exactamente uno de: ${SALUDES.join(', ')} — guión bajo aceptado: En_tratamiento`,
    },
    {
      col: 'Ubicacion',
      required: !ANIMAL_OPTIONAL_COLS.includes('Ubicacion'),
      type: 'text' as const,
      desc: 'Lugar donde está el animal',
      ex: 'Establo norte',
      note: null,
    },
    {
      col: 'Precio_adq',
      required: !ANIMAL_OPTIONAL_COLS.includes('Precio_adq'),
      type: 'number' as const,
      desc: 'Precio de adquisición en pesos COP',
      ex: '5000000',
      note: 'Número entero — sin puntos, comas, decimales ni $',
    },
    {
      col: 'Fecha_adq',
      required: !ANIMAL_OPTIONAL_COLS.includes('Fecha_adq'),
      type: 'date' as const,
      desc: 'Fecha en que el animal entró al hato',
      ex: '2024-04-01',
      note: 'YYYY-MM-DD. No puede ser futura ni anterior al nacimiento',
    },
    {
      col: 'Notas',
      required: !ANIMAL_OPTIONAL_COLS.includes('Notas'),
      type: 'text' as const,
      desc: 'Observaciones sobre el animal',
      ex: 'Buena producción de leche',
      note: null,
    },
    {
      col: 'Sede',
      required: !ANIMAL_OPTIONAL_COLS.includes('Sede'),
      type: 'text' as const,
      desc: 'Sede a la que pertenece el animal',
      ex: 'Establo norte',
      note: 'Opcional — nombre exacto de una sede existente; vacía usa la sede activa',
    },
  ]
}
