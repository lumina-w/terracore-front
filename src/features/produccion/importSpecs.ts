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
    Fecha: {
      col: 'Fecha',
      type: 'date',
      desc: 'Fecha de producción',
      ex: '2026-05-01',
      note: 'Solo YYYY-MM-DD, no DD/MM/YYYY ni otro formato',
    },
    Producto: {
      col: 'Producto',
      type: 'option',
      desc: 'Tipo de producto producido',
      ex: examples('Producto'),
      note: optionsNote(
        productLabels,
        'Exactamente uno de (sin importar mayúsculas, tildes ni plural):',
      ),
    },
    Cantidad: {
      col: 'Cantidad',
      type: 'number',
      desc: 'Cantidad producida',
      ex: '180,5',
      note: 'Solo números, máximo 3 decimales con coma o punto, sin unidades',
    },
    Unidad: {
      col: 'Unidad',
      type: 'option',
      desc: 'Unidad de medida del producto',
      ex: examples('Unidad'),
      note: optionsNote([...units], 'Por ejemplo:'),
    },
    Responsable: {
      col: 'Responsable',
      type: 'text',
      desc: 'Nombre o correo de un usuario de tu equipo',
      ex: 'ana@finca.co',
      note: 'Debe existir en Usuarios; déjalo vacío si el lote no tiene responsable',
    },
    Insumos: {
      col: 'Insumos',
      type: 'text',
      desc: 'Insumos usados, separados por punto y coma',
      ex: examples('Insumos'),
      note: 'Cada uno como Nombre cantidad unidad. Queda como registro: importar no descuenta stock',
    },
    Horas: {
      col: 'Horas',
      type: 'number',
      desc: 'Horas de trabajo invertidas',
      ex: '4,5',
      note: 'Solo números, máximo 2 decimales',
    },
    Sede: facilitySpec(facilityNames, 'Sede a la que pertenece el lote'),
    Notas: notesSpec('Observaciones sobre el lote', examples('Notas')),
    Costo: moneySpec('Costo', 'Costo extra del lote, sin contar los insumos (COP)', '0'),
    // Same parsing rule as every money column; here 0 means "not sold".
    PrecioVenta: moneySpec(
      'PrecioVenta',
      'Precio de venta por unidad (COP)',
      '3200',
      'Escribe 0 si no se vende',
    ),
  }

  return IMPORT_HEADERS.map((h) => ({ ...byColumn[h], required: isRequiredImportColumn(h) }))
}
