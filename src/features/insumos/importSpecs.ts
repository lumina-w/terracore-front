import type { ImportColumnSpec } from '@/components/shared/importSpec'

/** Insumos import columns that may be left empty; every other one is required. */
export const INSUMO_OPTIONAL_COLS = ['ID', 'Nota', 'Sede']

export function insumoImportSpecs(CATEGORIAS: readonly string[]): ImportColumnSpec[] {
  return [
    {
      col: 'ID',
      required: !INSUMO_OPTIONAL_COLS.includes('ID'),
      type: 'text' as const,
      desc: 'Identificador único del insumo',
      ex: 'INS-001',
      note: 'Formato exacto: INS-NNN (3 dígitos) · Dejar en blanco = sistema genera · Único e irrepetible en el sistema',
    },
    {
      col: 'Nombre',
      required: !INSUMO_OPTIONAL_COLS.includes('Nombre'),
      type: 'text' as const,
      desc: 'Nombre del insumo',
      ex: 'Concentrado 18%',
      note: null,
    },
    {
      col: 'Categoria',
      required: !INSUMO_OPTIONAL_COLS.includes('Categoria'),
      type: 'option' as const,
      desc: 'Categoría del insumo',
      ex: 'Forraje',
      note: `Exactamente uno de: ${CATEGORIAS.join(', ')}`,
    },
    {
      col: 'Cantidad',
      required: !INSUMO_OPTIONAL_COLS.includes('Cantidad'),
      type: 'number' as const,
      desc: 'Cantidad disponible en inventario',
      ex: '1500',
      note: 'Solo números — punto para decimales',
    },
    {
      col: 'Minimo',
      required: !INSUMO_OPTIONAL_COLS.includes('Minimo'),
      type: 'number' as const,
      desc: 'Cantidad mínima de alerta',
      ex: '500',
      note: 'Solo números — punto para decimales',
    },
    {
      col: 'Unidad',
      required: !INSUMO_OPTIONAL_COLS.includes('Unidad'),
      type: 'text' as const,
      desc: 'Unidad de medida',
      ex: 'kg',
      note: null,
    },
    {
      col: 'Proveedor',
      required: !INSUMO_OPTIONAL_COLS.includes('Proveedor'),
      type: 'text' as const,
      desc: 'Nombre del proveedor',
      ex: 'Solla',
      note: null,
    },
    {
      col: 'UltimaCompra',
      required: !INSUMO_OPTIONAL_COLS.includes('UltimaCompra'),
      type: 'date' as const,
      desc: 'Fecha de última compra',
      ex: '2025-01-15',
      note: 'Solo YYYY-MM-DD — no DD/MM/YYYY ni otro formato. No fechas futuras.',
    },
    {
      col: 'CostoUnitario',
      required: !INSUMO_OPTIONAL_COLS.includes('CostoUnitario'),
      type: 'number' as const,
      desc: 'Costo unitario del insumo (COP)',
      ex: '15000',
      note: 'Solo números — punto para decimales, sin símbolos',
    },
    {
      col: 'Nota',
      required: !INSUMO_OPTIONAL_COLS.includes('Nota'),
      type: 'text' as const,
      desc: 'Observaciones sobre el insumo',
      ex: 'Proveedor confiable',
      note: null,
    },
    {
      col: 'Sede',
      required: !INSUMO_OPTIONAL_COLS.includes('Sede'),
      type: 'text' as const,
      desc: 'Sede a la que pertenece el insumo',
      ex: 'Bodega principal',
      note: 'Opcional — nombre exacto de una sede existente; vacía usa la sede activa',
    },
  ]
}
