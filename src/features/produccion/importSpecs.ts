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
import {
  IMPORT_HEADERS,
  NOTES_MAX,
  isRequiredImportColumn,
} from '@/features/produccion/produccionCsv'

/** Units the form offers, listed as examples in the spec. */
export const DEFAULT_UNITS = ['L', 'kg', 'unidades', 'saco', 'caja', 'g', 'ml']

/** The ID, Ubicación, Sede and Notas columns of Producción, described by the shared base. */
export function prodSharedColumns(facilityNames: readonly string[] = []): SharedImportColumns {
  return {
    location: {
      desc: 'Lugar de la sede donde se produjo el lote',
      ex: 'Sala de ordeño',
      examples: 'Sala de ordeño, Gallinero 2, Corral, etc.',
      rules: [
        'Obligatoria en todas las filas',
        'En los lotes agrícolas toma la ubicación del cultivo si coincide o la de la celda',
      ],
      context: ['Los animales del lote deben estar en esta ubicación el día de producción'],
    },
    facility: {
      names: facilityNames,
      desc: 'Sede a la que pertenece el lote',
      context: ['Los animales del lote deben estar en esta sede el día de producción'],
    },
    notes: {
      col: 'Notas del lote',
      desc: 'Observaciones sobre el lote',
      ex: 'Ordeño matutino',
      max: NOTES_MAX,
    },
  }
}

/**
 * The columns only Producción has, in `IMPORT_HEADERS` order (the order of the table on
 * screen); `prodSharedColumns` adds Ubicación, Sede and Notas. Required columns come from
 * the parser, so the table cannot drift from it.
 */
export function prodImportSpecs(
  productLabels: string[],
  _exampleRows: string[][] = [],
  units: readonly string[] = DEFAULT_UNITS,
  _facilityNames: string[] = [],
): ImportColumnSpec[] {
  const specs: Omit<ImportColumnSpec, 'required'>[] = [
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
      col: 'Identificador único',
      type: 'text',
      desc: 'Identificador del lote',
      ex: 'LEC-001',
      exEmpty: 'Vacía: el sistema asigna el ID',
      rule: {
        format: 'PREFIJO-NNN',
        values: ['Lo asigna el sistema según el Tipo (LEC-001, HUE-001)'],
        rules: ['Déjala vacía', 'Si el archivo trae un ID, se ignora'],
      },
    },
    {
      col: 'Nombre del lote',
      type: 'text',
      desc: 'Nombre libre del lote',
      ex: 'Ordeño de la mañana',
      rule: textRule(255),
    },
    {
      col: 'Rama productiva',
      type: 'option',
      desc: 'Rama de la producción',
      ex: 'Pecuaria',
      rule: optionsRule(
        ['Pecuaria', 'Agrícola'],
        ['Obligatoria en todas las filas', 'Debe coincidir con el Tipo de producción'],
      ),
    },
    {
      col: 'Tipo de producto',
      type: 'option',
      desc: 'Tipo de producción',
      ex: productLabels[0] ?? 'Leche',
      rule: optionsRule(productLabels, ['Sin importar mayúsculas, tildes ni plural']),
      context: ['Decide el prefijo del ID y qué animales o cultivos pueden producirlo'],
    },
    {
      col: 'Nombre del producto',
      type: 'text',
      desc: 'Lo que se obtuvo dentro del tipo',
      ex: 'Leche cruda de vaca',
      rule: textRule(255),
    },
    {
      col: 'Fecha de producción',
      type: 'date',
      desc: 'Fecha de producción',
      ex: '2026-05-01',
      rule: dateRule(['No puede ser posterior al cierre de su cultivo']),
    },
    {
      col: 'Animales',
      type: 'option',
      desc: 'Animales que aportaron (lotes pecuarios)',
      ex: 'Lola, Rosa',
      rule: {
        format: 'nombre_animal, nombre_animal',
        values: ['Los nombres de animales registrados en Animales, separados por coma'],
        rules: [
          'Obligatoria en lotes pecuarios (salvo Productos apícolas y Otro)',
          'Conexión interna: el sistema valida cada nombre y lo enlaza con el animal registrado',
          'Cada nombre debe ser único: si dos animales se llaman igual, cambia el nombre de uno',
          'Compatibles con el producto y en la sede y la ubicación del lote ese día',
          'En el formulario se eligen de la lista',
          'Vacía en lotes agrícolas y apícolas',
        ],
      },
      context: ['En la vista previa, debajo de cada nombre se ve el ID del animal enlazado'],
    },
    {
      col: 'Cultivo',
      type: 'option',
      desc: 'Cultivo del que salió el lote (lotes agrícolas)',
      ex: 'Café ladera norte',
      rule: {
        format: 'nombre_cultivo',
        values: ['El nombre de un cultivo registrado en Cultivos'],
        rules: [
          'Obligatoria en lotes agrícolas; vacía en lotes pecuarios',
          'Conexión interna: el sistema valida el nombre y lo enlaza con el cultivo registrado',
          'Si dos cultivos se llaman igual, se usa el de la sede de la fila y luego el que sigue en curso',
          'En el formulario se elige de la lista',
        ],
      },
      context: [
        'El lote toma la sede y la ubicación del cultivo',
        'En la vista previa, debajo del nombre se ve el ID del cultivo enlazado',
      ],
    },
    {
      col: 'Cantidad producida',
      type: 'number',
      desc: 'Cantidad producida, en la Unidad de la fila',
      ex: '85',
      rule: decimalRule(3, ['Mayor que 0']),
    },
    {
      col: 'Unidad',
      type: 'option',
      desc: 'Unidad de medida del producto',
      ex: 'L',
      rule: {
        format: 'Texto',
        values: [...units],
        rules: ['Una de las de la lista u otra unidad que uses'],
      },
    },
    {
      col: 'Área producida',
      type: 'number',
      desc: 'Hectáreas recolectadas en este lote (lotes agrícolas)',
      ex: '1,5',
      rule: decimalRule(
        2,
        ['Desde 0, sin pasar del área sembrada del cultivo'],
        ['Vacía si se cosechó todo o el lote es pecuario'],
      ),
    },
    {
      col: 'Cantidad disponible',
      type: 'number',
      desc: 'Cantidad disponible del lote',
      ex: '85',
      rule: decimalRule(3, [
        'Lo calcula el sistema al restar ventas y salidas',
        'Si el archivo trae un valor, se ignora',
      ]),
    },
    {
      col: 'Estado de producción',
      type: 'option',
      desc: 'Estado actual del lote',
      ex: 'Disponible',
      rule: optionsRule(
        ['Disponible', 'Agotado', 'Anulado'],
        [
          'Lo calcula el sistema según el stock disponible o si fue anulado',
          'Si el archivo trae un valor, se ignora',
        ],
      ),
    },
    {
      col: 'Fecha de anulación',
      type: 'date',
      desc: 'Fecha en la que se anuló el lote',
      ex: '2026-05-02',
      exEmpty: 'Vacía mientras no esté anulado',
      rule: dateRule([
        'La asigna el sistema al anular el lote',
        'Si el archivo trae un valor, se ignora',
      ]),
    },
    {
      col: 'Motivo de anulación',
      type: 'text',
      desc: 'Motivo por el que se anuló el lote',
      ex: 'Registro duplicado',
      exEmpty: 'Vacía mientras no esté anulado',
      rule: {
        format: 'Texto libre',
        values: ['Máximo 500 caracteres'],
        rules: ['Se registra al anular el lote', 'Si el archivo trae un valor, se ignora'],
      },
    },
    {
      col: 'Insumos consumidos',
      type: 'text',
      desc: 'Insumos usados, separados por punto y coma',
      ex: 'Concentrado 12 kg; Sal mineralizada 1,5 kg',
      rule: {
        format: 'Nombre cantidad unidad; Nombre cantidad unidad',
        values: ['Cada insumo con su cantidad y unidad'],
        rules: ['Queda como registro: importar no descuenta stock de Insumos', 'Puede ir vacía'],
      },
    },
    {
      ...moneySpec(
        'Costo extra',
        'Costos del lote aparte de los insumos, como transporte (COP)',
        '9000',
      ),
      context: ['Suma al costo del lote, que Finanzas cuenta como costo de lo vendido'],
    },
    {
      col: 'Costo total',
      type: 'number',
      desc: 'Costo total calculado del lote (COP)',
      ex: '9000',
      rule: {
        format: 'Número decimal',
        rules: ['Lo calcula el sistema. Si el archivo trae un valor, se ignora.'],
      },
    },
    {
      col: 'Costo por unidad',
      type: 'number',
      desc: 'Costo calculado por unidad (COP)',
      ex: '105,88',
      rule: {
        format: 'Número decimal',
        rules: ['Lo calcula el sistema. Si el archivo trae un valor, se ignora.'],
      },
    },
    // Same parsing rule as every money column; here 0 means "not sold".
    moneySpec(
      'Precio de venta',
      'Precio estimado de venta por unidad (COP)',
      '3200',
      'Escribe 0 si no se vende',
    ),
    {
      col: 'Responsable',
      type: 'option',
      desc: 'Usuario de tu equipo a cargo del lote',
      ex: 'Ana Pérez',
      rule: {
        format: 'nombre_usuario',
        values: ['El nombre o el correo de un usuario registrado en Usuarios'],
        rules: [
          'Conexión interna: el sistema valida el nombre y lo enlaza con el usuario',
          'Si dos usuarios se llaman igual, escribe su correo',
          'En el formulario se elige de la lista',
          'Puede ir vacía',
        ],
      },
    },
    {
      col: 'Horas de trabajo',
      type: 'number',
      desc: 'Horas de trabajo invertidas',
      ex: '4,5',
      rule: decimalRule(2, ['Desde 0']),
    },
  ]
  return buildImportSpecs(
    IMPORT_HEADERS,
    specs.map((s) => ({ ...s, required: isRequiredImportColumn(s.col) })),
    prodSharedColumns(_facilityNames),
  )
}
