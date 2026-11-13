import type { ImportColumnSpec } from '@/components/shared/importSpec'
import { facilitySpec, moneySpec, notesSpec, optionsNote } from '@/components/shared/importCommon'

/** Same lists the Insumos form offers. */
export const INSUMO_CATEGORIAS = [
  'Alimento',
  'Medicamento',
  'Vacuna',
  'Fertilizante',
  'Pesticida',
  'Combustible',
  'Forraje',
  'Semillas',
  'Limpieza',
  'Suplementos',
  'Otro',
] as const

export const INSUMO_UNIDADES = ['L', 'kg', 'unidad', 'saco', 'caja', 'g', 'ml'] as const

/**
 * The template, spec and preview columns, in the order of the Insumos table. Unidad has
 * no table column (it is shown with the quantity), so it sits next to Cantidad; Sede is
 * import-only and goes last. The parser also reads the older names (Código, Nota).
 */
export const INSUMO_CSV_COLS = [
  'ID',
  'Nombre',
  'Categoria',
  'Cantidad',
  'Unidad',
  'Minimo',
  'Proveedor',
  'UltimaCompra',
  'CostoUnitario',
  'Notas',
  'Sede',
] as const

const QTY_RULE =
  'Número mayor o igual a 0, con hasta 3 decimales: 0,5 y 1.25 valen; 1.500 se rechaza por ambiguo'

/** Insumos import columns that may be left empty; every other one is required. */
export const INSUMO_OPTIONAL_COLS = ['ID', 'Notas', 'Sede']

export function insumoImportSpecs(
  categorias: readonly string[] = INSUMO_CATEGORIAS,
  facilityNames: string[] = [],
  unidades: readonly string[] = INSUMO_UNIDADES,
): ImportColumnSpec[] {
  const byCol: Record<(typeof INSUMO_CSV_COLS)[number], Omit<ImportColumnSpec, 'required'>> = {
    ID: {
      col: 'ID',
      type: 'id',
      desc: 'Identificador único del insumo',
      ex: 'INS-001',
      note: 'Formato exacto: INS-NNN (3 dígitos) · Dejar en blanco = sistema genera · Único e irrepetible en el sistema',
    },
    Nombre: {
      col: 'Nombre',
      type: 'text',
      desc: 'Nombre del insumo',
      ex: 'Concentrado 18%',
      note: null,
    },
    Categoria: {
      col: 'Categoria',
      type: 'option',
      desc: 'Categoría del insumo',
      ex: 'Forraje',
      note: optionsNote([...categorias]),
    },
    Cantidad: {
      col: 'Cantidad',
      type: 'number',
      desc: 'Cantidad disponible en inventario',
      ex: '1500',
      note: QTY_RULE,
    },
    Unidad: {
      col: 'Unidad',
      type: 'option',
      desc: 'Unidad de medida',
      ex: 'kg',
      note: optionsNote([...unidades]),
    },
    Minimo: {
      col: 'Minimo',
      type: 'number',
      desc: 'Cantidad mínima de alerta',
      ex: '500',
      note: QTY_RULE,
    },
    Proveedor: {
      col: 'Proveedor',
      type: 'text',
      desc: 'Nombre del proveedor',
      ex: 'Solla',
      note: null,
    },
    UltimaCompra: {
      col: 'UltimaCompra',
      type: 'date',
      desc: 'Fecha de última compra',
      ex: '2025-01-15',
      note: 'Solo YYYY-MM-DD: no DD/MM/YYYY ni otro formato. No fechas futuras.',
    },
    CostoUnitario: moneySpec('CostoUnitario', 'Costo unitario del insumo (COP)', '15000'),
    Notas: notesSpec('Observaciones sobre el insumo', 'Proveedor confiable'),
    Sede: facilitySpec(facilityNames, 'Sede a la que pertenece el insumo'),
  }
  return INSUMO_CSV_COLS.map((c) => ({
    ...byCol[c],
    required: !INSUMO_OPTIONAL_COLS.includes(c),
  }))
}
