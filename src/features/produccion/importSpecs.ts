import type { ImportColumnSpec } from '@/components/shared/importSpec'
import { isRequiredImportColumn } from './produccionCsv'

/** The spec table of the production import: its required columns come from the parser. */
/** Units the form offers, listed as examples in the spec. */
export const DEFAULT_UNITS = ['L', 'kg', 'unidades', 'saco', 'caja', 'g', 'ml']

export function prodImportSpecs(
  productLabels: string[],
  exampleRows: string[][],
  UNIDADES_PROD: readonly string[] = DEFAULT_UNITS,
): ImportColumnSpec[] {
  return [
    {
      col: 'Fecha',
      required: isRequiredImportColumn('Fecha'),
      type: 'date' as const,
      desc: 'Fecha de producción',
      ex: '2026-05-01',
      note: 'Solo YYYY-MM-DD, no DD/MM/YYYY ni otro formato',
    },
    {
      col: 'Producto',
      required: isRequiredImportColumn('Producto'),
      type: 'option' as const,
      desc: 'Tipo de producto producido',
      ex: exampleRows.map((r) => r[1]).join(' / '),
      note: `Uno de: ${productLabels.join(', ')} (sin importar mayúsculas, tildes ni plural)`,
    },
    {
      col: 'Cantidad',
      required: isRequiredImportColumn('Cantidad'),
      type: 'number' as const,
      desc: 'Cantidad producida',
      ex: '180,5',
      note: 'Solo números, máximo 3 decimales con coma o punto, sin unidades',
    },
    {
      col: 'Unidad',
      required: isRequiredImportColumn('Unidad'),
      type: 'option' as const,
      desc: 'Unidad de medida del producto',
      ex: exampleRows.map((r) => r[3]).join(' / '),
      note: `Por ejemplo: ${UNIDADES_PROD.join(', ')}`,
    },
    {
      col: 'Insumos',
      required: isRequiredImportColumn('Insumos'),
      type: 'text' as const,
      desc: 'Insumos usados, separados por punto y coma',
      ex: exampleRows.map((r) => r[4]).join(' / '),
      note: 'Cada uno como Nombre cantidad unidad. Queda como registro: importar no descuenta stock',
    },
    {
      col: 'Responsable',
      required: isRequiredImportColumn('Responsable'),
      type: 'text' as const,
      desc: 'Nombre o correo de un usuario de tu equipo',
      ex: 'ana@finca.co',
      note: 'Debe existir en Usuarios; déjalo vacío si el lote no tiene responsable',
    },
    {
      col: 'Horas',
      required: isRequiredImportColumn('Horas'),
      type: 'number' as const,
      desc: 'Horas de trabajo invertidas',
      ex: '4,5',
      note: 'Solo números, máximo 2 decimales',
    },
    {
      col: 'Costo',
      required: isRequiredImportColumn('Costo'),
      type: 'number' as const,
      desc: 'Costo extra del lote, sin contar los insumos (COP)',
      ex: '0',
      note: 'Número mayor o igual a 0, máximo 2 decimales. Escribe 0 si no tuvo costo',
    },
    {
      col: 'PrecioVenta',
      required: isRequiredImportColumn('PrecioVenta'),
      type: 'number' as const,
      desc: 'Precio de venta por unidad (COP)',
      ex: '3200',
      note: 'Número mayor o igual a 0, máximo 2 decimales. Escribe 0 si no se vende',
    },
    {
      col: 'Notas',
      required: isRequiredImportColumn('Notas'),
      type: 'text' as const,
      desc: 'Observaciones sobre el lote',
      ex: exampleRows.map((r) => r[9]).join(' / '),
      note: null,
    },
    {
      col: 'Sede',
      required: isRequiredImportColumn('Sede'),
      type: 'text' as const,
      desc: 'Sede a la que pertenece el lote',
      ex: 'Finca norte',
      note: 'Nombre exacto de una sede existente; vacía o ausente usa la sede activa',
    },
  ]
}
