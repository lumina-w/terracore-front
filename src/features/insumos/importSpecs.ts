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
import { DOSE_UNITS } from '@/features/salud-animal/types'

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
 * Canonical order of Insumos fields: shared by the table, the Add/Edit
 * modals and the CSV instructions/template/export.
 */
export const INSUMO_FIELD_ORDER = [
  'id',
  'nombre',
  'categoria',
  'proveedor',
  'cantidad',
  'contenido',
  'minimo',
  'ubicacion',
  'sede',
  '_stock',
  'ultimaCompra',
  'unit_cost',
  'created_at',
  'nota',
  'acciones',
] as const

export type InsumoFieldKey = (typeof INSUMO_FIELD_ORDER)[number]

const INSUMO_CSV_BY_KEY: Partial<Record<InsumoFieldKey, string | readonly string[]>> = {
  id: 'Identificador único',
  nombre: 'Nombre del insumo',
  categoria: 'Tipo de insumo',
  proveedor: 'Proveedor',
  cantidad: ['Cantidad en stock', 'Unidad'],
  contenido: ['Contenido por unidad', 'Unidad del contenido'],
  minimo: 'Stock mínimo',
  ubicacion: 'Ubicación',
  sede: 'Sede',
  _stock: 'Nivel de stock',
  ultimaCompra: 'Fecha de la última compra',
  unit_cost: 'Costo unitario',
  nota: 'Notas del insumo',
  created_at: 'Fecha de creación',
}

/**
 * The template, spec and preview columns, derived from `INSUMO_FIELD_ORDER`.
 * Unidad has no table column (it is shown with the quantity), so it sits next
 * to Cantidad; Stock is computed and is not imported. The parser also reads the
 * older names (Código, Categoria, Minimo, UltimaCompra, CostoUnitario, Nota).
 */
export const INSUMO_CSV_COLS: readonly string[] = deriveCsvOrder(
  INSUMO_FIELD_ORDER,
  INSUMO_CSV_BY_KEY,
)

/** Insumos import columns that may be left empty; every other one is required. */
export const INSUMO_OPTIONAL_COLS = [
  'Fecha de creación',
  'Nivel de stock',
  'Proveedor',
  'Contenido por unidad',
  'Unidad del contenido',
  'Fecha de la última compra',
  'Notas del insumo',
]

/** The units a content per unit is written in: the ones a Salud animal dose takes. */
export const INSUMO_CONTENT_UNITS = DOSE_UNITS

/** Longest text the backend takes: `name` and `supplier` are 255, `nota` is capped here. */
export const INSUMO_NAME_MAX = 255
export const INSUMO_SUPPLIER_MAX = 255
export const INSUMO_NOTES_MAX = 500

export const insumoPrefixOf = (tipo: string): string =>
  INSUMO_TIPO_PREFIX[tipo as keyof typeof INSUMO_TIPO_PREFIX] ?? tipo.slice(0, 3).toUpperCase()

/** The ID, Ubicación, Sede and Notas columns of Insumos, described by the shared base. */
export function insumoSharedColumns(
  categorias: readonly string[] = INSUMO_CATEGORIAS,
  facilityNames: readonly string[] = [],
): SharedImportColumns {
  return {
    id: {
      desc: 'Identificador único del insumo. Su prefijo equivale al tipo de insumo',
      ex: 'ALI-001',
      prefixes: categorias.map((c) => [insumoPrefixOf(c), c]),
      matchCol: 'Tipo de insumo',
    },
    location: {
      desc: 'Lugar dentro de la sede donde se guarda el insumo',
      ex: 'Bodega 1',
      examples: 'Bodega 1, Cuarto frío, Estante A, etc.',
    },
    facility: {
      names: facilityNames,
      desc: 'Sede a la que pertenece el insumo',
      context: [
        'Al importar Salud animal, si dos insumos se llaman igual, se usa el de la sede del animal',
      ],
    },
    notes: {
      col: 'Notas del insumo',
      desc: 'Observaciones sobre el insumo',
      ex: 'Guardar en lugar seco',
      max: INSUMO_NOTES_MAX,
    },
  }
}

/** The columns only Insumos has; `insumoSharedColumns` adds the shared ones. */
export function insumoOwnSpecs(
  categorias: readonly string[] = INSUMO_CATEGORIAS,
  unidades: readonly string[] = INSUMO_UNIDADES,
  /** The Proveedores catalog when the plan has it; undefined below Profesional. */
  suppliers?: readonly string[],
): ImportColumnSpec[] {
  const specs: Omit<ImportColumnSpec, 'required'>[] = [
    {
      col: 'Nivel de stock',
      type: 'text',
      desc: 'Nivel de stock calculado según la Cantidad y el Mínimo',
      ex: 'Suficiente',
      rule: {
        format: 'texto',
        rules: ['Lo calcula el sistema al importar. No lo edites ni lo llenes manualmente.'],
      },
    },
    {
      col: 'Fecha de creación',
      type: 'date',
      desc: 'Fecha en que se creó el registro',
      ex: '2026-11-17',
      rule: {
        format: 'YYYY-MM-DD',
        rules: ['La asigna el sistema al importar. No la edites ni la llenes manualmente.'],
      },
    },
    {
      col: 'Nombre del insumo',
      type: 'text',
      desc: 'Nombre del insumo',
      ex: 'Concentrado lechero 18%',
      rule: textRule(INSUMO_NAME_MAX, [
        'Único en su sede: no puede repetir el de otro insumo de la misma sede, en el sistema ni en el archivo',
      ]),
      context: [
        'Es el nombre con el que se enlaza el insumo: los Insumos de un lote de Producción y la Vacuna o el producto de Salud animal',
      ],
    },
    {
      col: 'Tipo de insumo',
      type: 'option',
      desc: 'Tipo de insumo',
      ex: 'Alimento',
      rule: optionsRule([...categorias]),
      context: [
        'Decide el prefijo del ID',
        'Salud animal solo acepta como vacuna un insumo de tipo Vacuna',
      ],
    },
    suppliers
      ? {
          col: 'Proveedor',
          type: 'option',
          desc: 'Proveedor registrado en Finanzas que vende el insumo',
          ex: suppliers[0] ?? 'Solla',
          rule: {
            format: 'nombre_proveedor',
            values:
              suppliers.length > 0 ? [...suppliers] : ['Los proveedores registrados en Finanzas'],
            rules: [
              'Conexión interna: el sistema valida el nombre y lo enlaza con el proveedor registrado',
              'El nombre exacto de un proveedor activo de Finanzas, sin importar mayúsculas ni tildes',
              'En el formulario se elige de la lista',
              'Puede ir vacío si el insumo ya estaba en la finca sin una compra registrada',
            ],
          },
          context: ['Los proveedores se registran en Finanzas, pestaña Proveedores'],
        }
      : {
          col: 'Proveedor',
          type: 'text',
          desc: 'Nombre de quien vende el insumo',
          ex: 'Solla',
          rule: textRule(INSUMO_SUPPLIER_MAX, [
            'Puede ir vacío si el insumo ya estaba en la finca sin una compra registrada',
          ]),
          context: [
            'Queda guardado como texto y aparece como sugerencia en el formulario',
            'Con el plan Profesional se enlaza con el catálogo de Proveedores de Finanzas',
          ],
        },
    {
      col: 'Cantidad en stock',
      type: 'number',
      desc: 'Cantidad que hay hoy en inventario, en la Unidad de la fila',
      ex: '1250,5',
      rule: decimalRule(3, ['Rango: desde 0']),
      context: [
        'Queda como movimiento "Inventario inicial" en Movimientos',
        'Después solo cambia con entradas, salidas, lotes de Producción y eventos de Salud animal',
      ],
    },
    {
      col: 'Unidad',
      type: 'option',
      desc: 'Unidad de medida del stock',
      ex: 'kg',
      rule: optionsRule([...unidades]),
      context: [
        'Producción y Salud animal descuentan en esta unidad',
        'Una dosis de Salud animal en otra unidad solo se descuenta si el insumo tiene su contenido por unidad (1 caja = 200 ml)',
      ],
    },
    {
      col: 'Contenido por unidad',
      type: 'number',
      desc: 'Cuánto trae cada unidad del stock, cuando se aplica en otra unidad',
      ex: '200',
      rule: decimalRule(
        3,
        ['Mayor que 0'],
        ['Va junto con Unidad del contenido: las dos llenas o las dos vacías', 'Puede ir vacío'],
      ),
      context: [
        'Una caja de vacuna con 200 ml lleva 200 aquí y ml en Unidad del contenido',
        'Con él, Salud animal descuenta una dosis en ml de un stock que se guarda en cajas',
      ],
    },
    {
      col: 'Unidad del contenido',
      type: 'option',
      desc: 'Unidad en la que se mide el contenido de cada unidad del stock',
      ex: 'ml',
      rule: optionsRule(
        [...INSUMO_CONTENT_UNITS],
        ['Va junto con Contenido por unidad', 'Distinta de la Unidad del stock', 'Puede ir vacía'],
      ),
    },
    {
      col: 'Stock mínimo',
      type: 'number',
      desc: 'Cantidad mínima antes de alertar, en la misma Unidad',
      ex: '500',
      rule: decimalRule(3, ['Rango: desde 0']),
      context: [
        'Con menos de esta cantidad el insumo pasa a Stock crítico y llega la alerta',
        'Hasta 1,5 veces el mínimo se muestra como Stock bajo',
      ],
    },
    {
      col: 'Fecha de la última compra',
      type: 'date',
      desc: 'Fecha de la última compra',
      ex: '2025-01-15',
      rule: dateRule(['No puede ser futura', 'Puede ir vacía']),
    },
    {
      ...moneySpec('Costo unitario', 'Costo de cada unidad del stock, en pesos COP', '15000'),
      context: [
        'Finanzas lo usa para el gasto de insumos y el costo de cada lote de Producción y evento de Salud animal',
      ],
    },
  ]
  return specs.map((s) => ({ ...s, required: !INSUMO_OPTIONAL_COLS.includes(s.col) }))
}

/**
 * The spec table of the Insumos import, in the order of `INSUMO_CSV_COLS`. Kept for the
 * callers that want the whole list; the modal passes own and shared specs apart.
 */
export function insumoImportSpecs(
  categorias: readonly string[] = INSUMO_CATEGORIAS,
  facilityNames: string[] = [],
  unidades: readonly string[] = INSUMO_UNIDADES,
  suppliers?: readonly string[],
): ImportColumnSpec[] {
  return buildImportSpecs(
    INSUMO_CSV_COLS,
    insumoOwnSpecs(categorias, unidades, suppliers),
    insumoSharedColumns(categorias, facilityNames),
  )
}
