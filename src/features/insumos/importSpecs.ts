import type { ImportColumnSpec } from '@/components/shared/importSpec'
import {
  facilitySpec,
  idSpec,
  moneySpec,
  notesSpec,
  optionsNote,
} from '@/components/shared/importCommon'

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

/** The ID prefix of each supply type: its first three letters. */
export const INSUMO_TIPO_PREFIX: Record<(typeof INSUMO_CATEGORIAS)[number], string> = {
  Alimento: 'ALI',
  Medicamento: 'MED',
  Vacuna: 'VAC',
  Fertilizante: 'FER',
  Pesticida: 'PES',
  Combustible: 'COM',
  Forraje: 'FOR',
  Semillas: 'SEM',
  Limpieza: 'LIM',
  Suplementos: 'SUP',
  Otro: 'OTR',
}

/** Next free `PREFIX-NNN` for `tipo`, counting every code already used. */
export function nextInsumoCode(tipo: string, taken: readonly string[]): string {
  const prefix =
    INSUMO_TIPO_PREFIX[tipo as keyof typeof INSUMO_TIPO_PREFIX] ?? tipo.slice(0, 3).toUpperCase()
  const re = new RegExp(`^${prefix}-(\\d+)$`)
  const max = taken.reduce((m, code) => {
    const match = code.match(re)
    return match ? Math.max(m, parseInt(match[1], 10)) : m
  }, 0)
  return `${prefix}-${String(max + 1).padStart(3, '0')}`
}

/**
 * The template, spec and preview columns, in the order of the Insumos table. Unidad has no
 * table column (it is shown with the quantity), so it sits next to Cantidad; Stock is
 * computed and is not imported. The parser also reads the older names (Código, Categoria,
 * Minimo, UltimaCompra, CostoUnitario, Nota).
 */
export const INSUMO_CSV_COLS = [
  'ID',
  'Nombre',
  'Tipo',
  'Proveedor',
  'Cantidad',
  'Unidad',
  'Mínimo',
  'Ubicación',
  'Sede',
  'Última compra',
  'Costo unit.',
  'Notas',
] as const

const QTY_RULE =
  'Número mayor o igual a 0, con hasta 3 decimales: 0,5 y 1.25 valen; 1.500 se rechaza por ambiguo'

/** Insumos import columns that may be left empty; every other one is required. */
export const INSUMO_OPTIONAL_COLS = ['Proveedor', 'Última compra', 'Notas', 'Sede']

export function insumoImportSpecs(
  categorias: readonly string[] = INSUMO_CATEGORIAS,
  facilityNames: string[] = [],
  unidades: readonly string[] = INSUMO_UNIDADES,
): ImportColumnSpec[] {
  const byCol: Record<(typeof INSUMO_CSV_COLS)[number], Omit<ImportColumnSpec, 'required'>> = {
    ID: idSpec({
      desc: 'Identificador único del insumo. Su prefijo equivale al tipo de insumo',
      ex: 'FOR-001',
      prefixes: categorias.map((c) => [
        INSUMO_TIPO_PREFIX[c as keyof typeof INSUMO_TIPO_PREFIX] ?? c.slice(0, 3).toUpperCase(),
        c,
      ]),
      matchCol: 'Tipo',
    }),
    Nombre: {
      col: 'Nombre',
      type: 'text',
      desc: 'Nombre del insumo',
      ex: 'Concentrado 18%',
      note: null,
    },
    Tipo: {
      col: 'Tipo',
      type: 'option',
      desc: 'Tipo de insumo',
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
    Mínimo: {
      col: 'Mínimo',
      type: 'number',
      desc: 'Cantidad mínima de alerta',
      ex: '500',
      note: QTY_RULE,
    },
    Ubicación: {
      col: 'Ubicación',
      type: 'text',
      desc: 'Lugar dentro de la sede donde se guarda el insumo',
      ex: 'Bodega 1',
      note: 'Texto libre: una misma sede puede tener Bodega 1, Cuarto frío, Estante A, etc.',
    },
    Proveedor: {
      col: 'Proveedor',
      type: 'text',
      desc: 'Nombre del proveedor',
      ex: 'Solla',
      note: 'Puede ir vacío si el insumo ya estaba en la finca sin una compra registrada',
    },
    'Última compra': {
      col: 'Última compra',
      type: 'date',
      desc: 'Fecha de última compra',
      ex: '2025-01-15',
      note: 'Solo YYYY-MM-DD: no DD/MM/YYYY ni otro formato. No fechas futuras. Puede ir vacía',
    },
    'Costo unit.': moneySpec('Costo unit.', 'Costo unitario del insumo (COP)', '15000'),
    Notas: notesSpec('Observaciones sobre el insumo', 'Proveedor confiable'),
    Sede: facilitySpec(facilityNames, 'Sede a la que pertenece el insumo'),
  }
  return INSUMO_CSV_COLS.map((c) => ({
    ...byCol[c],
    required: !INSUMO_OPTIONAL_COLS.includes(c),
  }))
}
