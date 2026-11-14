import type { ImportColumnSpec } from '@/components/shared/importSpec'
import { facilitySpec, moneySpec, notesSpec, optionsNote } from '@/components/shared/importCommon'
import {
  IMPORT_HEADERS,
  importCol,
  isRequiredImportColumn,
  type ImportHeader,
} from './produccionCsv'

/** Units the form offers, listed as examples in the spec. */
export const DEFAULT_UNITS = ['L', 'kg', 'unidades', 'saco', 'caja', 'g', 'ml']

/**
 * The spec table of the production import, one row per column in `IMPORT_HEADERS`
 * order (the order of the table on screen). Its required columns come from the
 * parser, so the table cannot drift from it.
 */
export function prodImportSpecs(
  productLabels: string[],
  exampleRows: string[][],
  units: readonly string[] = DEFAULT_UNITS,
  facilityNames: string[] = [],
): ImportColumnSpec[] {
  const examples = (h: ImportHeader) =>
    exampleRows
      .map((r) => r[importCol(h)] ?? '')
      .filter(Boolean)
      .join(' / ')

  const byColumn: Record<ImportHeader, Omit<ImportColumnSpec, 'required'>> = {
    Nombre: {
      col: 'Nombre',
      type: 'text',
      desc: 'Nombre libre del lote',
      ex: examples('Nombre') || 'Ordeño de la mañana',
      note: null,
    },
    Rama: {
      col: 'Rama',
      type: 'option',
      desc: 'Pecuaria o Agrícola. Sale del tipo; solo hace falta con el tipo Otro',
      ex: examples('Rama'),
      note: optionsNote(['Pecuaria', 'Agrícola']),
    },
    Tipo: {
      col: 'Tipo',
      type: 'option',
      desc: 'Tipo de producción. Define el prefijo del ID (LEC-001, HUE-001)',
      ex: examples('Tipo'),
      note: optionsNote(
        productLabels,
        'Exactamente uno de (sin importar mayúsculas, tildes ni plural):',
      ),
    },
    Producto: {
      col: 'Producto',
      type: 'text',
      desc: 'Lo que se obtuvo dentro del tipo',
      ex: examples('Producto'),
      note: 'Texto libre, por ejemplo Huevo de gallina o Café pergamino seco',
    },
    'Fecha prod.': {
      col: 'Fecha prod.',
      type: 'date',
      desc: 'Fecha de producción',
      ex: '2026-05-01',
      note: 'Solo YYYY-MM-DD, no DD/MM/YYYY ni otro formato',
    },
    Animales: {
      col: 'Animales',
      type: 'text',
      desc: 'Códigos de los animales que aportaron (lotes pecuarios), separados por coma',
      ex: examples('Animales'),
      note: 'Deben existir en Animales, ser compatibles con el producto y estar en la sede y la ubicación del lote ese día. Vacío en lotes agrícolas y apícolas',
    },
    Ciclo: {
      col: 'Ciclo',
      type: 'text',
      desc: 'Código del ciclo de cultivo del que salió el lote (lotes agrícolas)',
      ex: examples('Ciclo'),
      note: 'Debe existir en Cultivos. El lote toma la sede y la ubicación del ciclo. Vacío en lotes pecuarios',
    },
    Ubicación: {
      col: 'Ubicación',
      type: 'text',
      desc: 'Lugar de la sede donde se produjo el lote (Gallinero 2, Sala de ordeño)',
      ex: examples('Ubicación'),
      note: 'Obligatoria en lotes pecuarios; en los agrícolas sale del ciclo',
    },
    Sede: facilitySpec(facilityNames, 'Sede a la que pertenece el lote'),
    Cantidad: {
      col: 'Cantidad',
      type: 'number',
      desc: 'Cantidad producida',
      ex: '120',
      note: 'Solo números, máximo 3 decimales con coma, como 12,5, sin unidades',
    },
    Unidad: {
      col: 'Unidad',
      type: 'option',
      desc: 'Unidad de medida del producto',
      ex: examples('Unidad'),
      note: optionsNote([...units], 'Por ejemplo:'),
    },
    'Área cosechada': {
      col: 'Área cosechada',
      type: 'number',
      desc: 'Hectáreas recolectadas en este lote (lotes agrícolas)',
      ex: '1,5',
      note: 'Solo números, máximo 2 decimales, no más que el área sembrada del ciclo. Vacía si se cosechó todo o el lote es pecuario',
    },
    Insumos: {
      col: 'Insumos',
      type: 'text',
      desc: 'Insumos usados, separados por punto y coma',
      ex: examples('Insumos'),
      note: 'Cada uno como Nombre cantidad unidad. Queda como registro: importar no descuenta stock',
    },
    'Costo extra': moneySpec(
      'Costo extra',
      'Costos del lote aparte de los insumos, como mano de obra o transporte (COP)',
      '0',
    ),
    // Same parsing rule as every money column; here 0 means "not sold".
    'Precio venta': moneySpec(
      'Precio venta',
      'Precio de venta por unidad (COP)',
      '3200',
      'Escribe 0 si no se vende',
    ),
    Responsable: {
      col: 'Responsable',
      type: 'text',
      desc: 'Nombre o correo de un usuario de tu equipo',
      ex: 'ana@finca.co',
      note: 'Debe existir en Usuarios; déjalo vacío si el lote no tiene responsable',
    },
    Horas: {
      col: 'Horas',
      type: 'number',
      desc: 'Horas de trabajo invertidas',
      ex: '4,5',
      note: 'Solo números, máximo 2 decimales',
    },
    Notas: notesSpec('Observaciones sobre el lote', examples('Notas')),
  }

  return IMPORT_HEADERS.map((h) => ({ ...byColumn[h], required: isRequiredImportColumn(h) }))
}
