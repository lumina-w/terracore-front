import { hasLevel } from './tabs'
import type { FinancePlanLevel, FinanceSummary } from './types'

/** A text that is the same on every plan, or one that changes with it. */
type PerPlan = string | Partial<Record<FinancePlanLevel, string>>

export interface CalculationEntry {
  key: string
  /** Field of `calculo` in GET /finance/summary/ that describes the same value. */
  field?: string
  label: string
  /** Where the number comes from, in plain words. */
  how: string
  /** Modules that feed the number. */
  sources: PerPlan
  /** The calculation, written with words. */
  formula?: PerPlan
  /** What changes (or does not) on the tenant's plan. */
  planNote?: PerPlan
  /** A small worked example. */
  example?: PerPlan
  /** Lowest plan that computes it. */
  minLevel: FinancePlanLevel
}

/** What a card shows once resolved for the tenant's plan. */
export interface Explanation {
  key: string
  label: string
  how: string
  sources: string
  formula?: string
  planNote?: string
  example?: string
}

/**
 * One entry per value the Finanzas screens show. Mirrors
 * `build_statement_data` and `compute_lote_cost` in `backend/finance/services.py`:
 * change both together. Each card reads its own entry through `explain()`.
 */
export const CALCULATION_ENTRIES: CalculationEntry[] = [
  {
    key: 'ingresos',
    field: 'ingresos_mes',
    label: 'Ingresos del mes',
    how: 'Es lo que vendiste este mes: los lotes de producción con precio de venta más los animales que diste de baja por venta. Los lotes sin precio no suman.',
    sources: 'Producción y Animales',
    formula:
      'ventas de producción (cantidad x precio de venta) + valor de venta de los animales dados de baja en el mes',
    example:
      '20 litros de leche a $2.000 y 10 kg de queso a $15.000 suman $190.000; si además vendiste un novillo en $3.000.000, los ingresos son $3.190.000.',
    minLevel: 'semilla',
  },
  {
    key: 'ingresos-produccion',
    field: 'ingresos_produccion',
    label: 'Ventas de producción',
    how: 'Lo que vendiste de los lotes de producción del mes que tienen precio de venta.',
    sources: 'Producción',
    formula: 'cantidad x precio de venta de cada lote, sumados',
    minLevel: 'semilla',
  },
  {
    key: 'ingresos-animales',
    field: 'ingresos_animales',
    label: 'Ventas de animales',
    how: 'El valor de venta de los animales que diste de baja por venta en el mes, según la fecha de la baja.',
    sources: 'Animales',
    formula: 'valor de venta de cada animal dado de baja por venta en el mes, sumados',
    minLevel: 'semilla',
  },
  {
    key: 'ingresos-tipo',
    label: 'Ingresos por tipo de producto',
    how: 'Es el mismo cálculo de los ingresos del mes, pero separado según el tipo de producto de cada lote.',
    sources: 'Producción',
    formula: 'cantidad x precio de venta, sumado por tipo de producto',
    minLevel: 'semilla',
  },
  {
    key: 'gastos-salud',
    field: 'gastos_salud_mes',
    label: 'Gastos salud animal',
    how: 'Lo que costaron los tratamientos y vacunas que aplicaste durante el mes, según la fecha de aplicación.',
    sources: 'Salud animal',
    formula: 'costo de tratamiento de cada registro aplicado en el mes, sumados',
    minLevel: 'semilla',
  },
  {
    key: 'gastos-insumos',
    field: 'gastos.insumos',
    label: 'Insumos',
    how: 'Lo que invertiste en insumos en el mes. En Semilla sale de las entradas de stock; desde Profesional, de las compras registradas (las canceladas no cuentan).',
    sources: {
      semilla: 'Insumos (entradas de stock)',
      profesional: 'Finanzas > Compras',
      enterprise: 'Finanzas > Compras',
    },
    formula: {
      semilla: 'entradas del mes x costo unitario del insumo, menos las salidas con costo',
      profesional: 'total de cada compra del mes que no esté cancelada, sumados',
      enterprise: 'total de cada compra del mes que no esté cancelada, sumados',
    },
    example: {
      profesional:
        'Dos compras de $300.000 y $150.000, y una cancelada de $80.000, suman $450.000.',
      enterprise: 'Dos compras de $300.000 y $150.000, y una cancelada de $80.000, suman $450.000.',
    },
    minLevel: 'semilla',
  },
  {
    key: 'gastos-animales',
    field: 'gastos.animales',
    label: 'Animales',
    how: 'Lo que pagaste por los animales que llegaron al hato en el mes, según su fecha de adquisición. Un animal sin fecha de adquisición no suma.',
    sources: 'Animales',
    formula: 'precio de compra de cada animal adquirido en el mes, sumados',
    minLevel: 'semilla',
  },
  {
    key: 'gastos-cultivos',
    field: 'gastos.cultivos',
    label: 'Cultivos',
    how: 'El costo de siembra y de ciclo de los cultivos que sembraste en el mes. El valor completo cuenta en el mes de la siembra.',
    sources: 'Cultivos',
    formula: 'costo de siembra + costo de ciclo de cada cultivo sembrado en el mes, sumados',
    minLevel: 'semilla',
  },
  {
    key: 'gastos-produccion',
    field: 'gastos.produccion',
    label: 'Producción',
    how: 'El costo extra (sin contar los insumos) que registraste en los lotes de producción del mes.',
    sources: 'Producción',
    formula: 'costo de cada lote del mes que tenga costo registrado, sumados',
    minLevel: 'semilla',
  },
  {
    key: 'gastos-herramientas',
    field: 'gastos.herramientas',
    label: 'Mantenimiento de herramientas',
    how: 'Lo que costó el último mantenimiento de las herramientas cuya fecha de mantenimiento cae en el mes.',
    sources: 'Herramientas',
    formula: 'costo del último mantenimiento de cada herramienta del mes, sumados',
    minLevel: 'profesional',
  },
  {
    key: 'perdidas',
    field: 'perdidas',
    label: 'Pérdidas',
    how: 'El valor estimado de lo que perdiste en el mes (mortalidad, desperdicio, robo, clima). Ya van incluidas en el total de gastos: no se suman otra vez.',
    sources: 'Finanzas > Pérdidas',
    formula: 'valor estimado de cada pérdida ocurrida en el mes, sumados',
    minLevel: 'enterprise',
  },
  {
    key: 'costos-desarrollo',
    field: 'costos_fijos',
    label: 'Costos fijos y variables',
    how: 'Todavía no se calculan, por eso no se muestran como $0 ni se suman en los gastos.',
    sources: 'Sin fuente de datos todavía',
    minLevel: 'enterprise',
  },
  {
    key: 'gastos-total',
    field: 'gastos.total',
    label: 'Total gastos',
    how: 'Es todo lo que gastaste en el mes, sumando las categorías que tu plan calcula: animales, insumos, salud, cultivos y producción (y desde Profesional, herramientas).',
    sources: 'Según el plan',
    formula: {
      semilla: 'salud animal',
      profesional: 'salud animal + insumos + producción + mantenimiento de herramientas',
      enterprise: 'salud animal + insumos + producción + mantenimiento de herramientas + pérdidas',
    },
    planNote: {
      semilla: 'En Semilla el total es solo salud animal.',
      profesional:
        'En Profesional suma salud animal, insumos (compras), producción y mantenimiento de herramientas.',
      enterprise:
        'En Enterprise suma salud animal, insumos (compras), producción, mantenimiento de herramientas y pérdidas.',
    },
    example: {
      semilla: 'Si en el mes gastaste $100.000 en salud animal, el total es $100.000.',
      profesional:
        'Salud $100.000 + insumos $200.000 + producción $50.000 + mantenimiento $25.000 = $375.000.',
      enterprise:
        'Las cuatro líneas suman $375.000 y las pérdidas son $80.000: el total es $455.000.',
    },
    minLevel: 'semilla',
  },
  {
    key: 'utilidad',
    field: 'utilidad_estimada',
    label: 'Utilidad estimada',
    how: 'Lo que te queda después de descontar los gastos del mes a lo que vendiste. Es una estimación: depende de los precios y costos que registres.',
    sources: 'Ingresos y gastos del mes',
    formula: 'ingresos del mes - total gastos del mes',
    planNote: {
      semilla: 'En Semilla los gastos que se descuentan son solo los de salud animal.',
      profesional:
        'En Profesional se descuentan salud animal, insumos, producción y mantenimiento de herramientas.',
      enterprise: 'En Enterprise se descuentan además las pérdidas.',
    },
    example: 'Ingresos de $1.000.000 y gastos de $400.000 dan una utilidad de $600.000.',
    minLevel: 'semilla',
  },
  {
    key: 'inventario',
    field: 'valor_inventario',
    label: 'Valor inventario insumos',
    how: 'Cuánto vale hoy lo que tienes guardado en el inventario de insumos. Es una foto de hoy: no depende del mes.',
    sources: 'Insumos',
    formula: 'cantidad x costo unitario de cada insumo vigente, sumados',
    example: '50 bultos a $40.000 valen $2.000.000.',
    minLevel: 'semilla',
  },
  {
    key: 'herramientas',
    field: 'valor_herramientas',
    label: 'Valor herramientas',
    how: 'Lo que costó adquirir las herramientas que tienes vigentes. Es una foto de hoy.',
    sources: 'Herramientas',
    formula: 'costo de adquisición de cada herramienta vigente, sumados',
    minLevel: 'profesional',
  },
  {
    key: 'hato',
    field: 'valor_hato',
    label: 'Valor del hato',
    how: 'Lo que pagaste por los animales que tienes vigentes. Es una foto de hoy.',
    sources: 'Animales',
    formula: 'precio de adquisición de cada animal vigente, sumados',
    minLevel: 'semilla',
  },
  {
    key: 'patrimonio',
    field: 'patrimonio_estimado',
    label: 'Total patrimonio',
    how: 'Es el valor de lo que tienes registrado hoy, según los módulos que incluye tu plan.',
    sources: {
      semilla: 'Insumos y Animales',
      profesional: 'Insumos, Herramientas y Animales',
      enterprise: 'Insumos, Herramientas y Animales',
    },
    formula: {
      semilla: 'valor inventario insumos + valor del hato',
      profesional: 'valor inventario insumos + valor herramientas + valor del hato',
      enterprise: 'valor inventario insumos + valor herramientas + valor del hato',
    },
    planNote: {
      semilla: 'En Semilla suma inventario de insumos y hato.',
      profesional: 'En Profesional suma también el valor de las herramientas.',
      enterprise: 'En Enterprise suma también el valor de las herramientas.',
    },
    example: {
      semilla: 'Inventario $500.000 + hato $2.000.000 = $2.500.000.',
      profesional: 'Inventario $500.000 + herramientas $300.000 + hato $2.000.000 = $2.800.000.',
      enterprise: 'Inventario $500.000 + herramientas $300.000 + hato $2.000.000 = $2.800.000.',
    },
    minLevel: 'semilla',
  },
  // Histórico: the same rules, read on the closed period.
  {
    key: 'resultado-periodo',
    label: 'Resultado del período',
    how: 'Los ingresos y gastos se calcularon con las mismas reglas del Resumen, pero sobre las fechas de este período. Es una foto guardada al generarlo.',
    sources: 'Producción, Salud animal y los módulos que tu plan incluía al generarlo',
    formula: 'utilidad neta = ingresos - gastos del período',
    example: 'Ingresos de $1.000.000 y gastos de $400.000 dan una utilidad neta de $600.000.',
    minLevel: 'semilla',
  },
  {
    key: 'patrimonio-cierre',
    label: 'Patrimonio al cierre',
    how: 'El valor de lo registrado en el momento en que se generó el período, con la misma regla del Resumen.',
    sources: {
      semilla: 'Insumos y Animales',
      profesional: 'Insumos, Herramientas y Animales',
      enterprise: 'Insumos, Herramientas y Animales',
    },
    formula: {
      semilla: 'valor inventario insumos + valor del hato',
      profesional: 'valor inventario insumos + valor herramientas + valor del hato',
      enterprise: 'valor inventario insumos + valor herramientas + valor del hato',
    },
    minLevel: 'semilla',
  },
  // Rentabilidad por lote.
  {
    key: 'lote-ingreso',
    label: 'Ingreso',
    how: 'Lo que vale la venta del lote.',
    sources: 'Producción',
    formula: 'cantidad del lote x precio de venta',
    example: '100 kg a $5.000 dan un ingreso de $500.000.',
    minLevel: 'profesional',
  },
  {
    key: 'lote-costo',
    label: 'Costo de insumos, otros costos y costo total',
    how: 'Los insumos son lo que costaron los que usaste en el lote, al costo unitario de cada insumo. Otros costos es el costo extra que registraste en el lote (sin contar los insumos). El costo total suma los dos; la mano de obra y la salud animal están en desarrollo y todavía no se suman.',
    sources: 'Producción e Insumos',
    formula: 'costo total = cantidad usada x costo unitario de cada insumo + costo extra del lote',
    minLevel: 'profesional',
  },
  {
    key: 'lote-margen',
    label: 'Margen y margen %',
    how: 'Lo que te queda del lote después de descontar el costo. El porcentaje te dice cuánto de cada peso vendido es ganancia.',
    sources: 'Ingreso y costo del lote',
    formula: 'margen = ingreso - costo total; margen % = margen / ingreso x 100',
    example: 'Ingreso $500.000 y costo $350.000: margen $150.000, que es el 30%.',
    minLevel: 'profesional',
  },
  {
    key: 'lote-sobrecosto',
    label: 'Alerta de sobrecosto',
    how: 'Se marca cuando el costo total del lote es mayor que su ingreso, es decir, cuando el lote dejó pérdida.',
    sources: 'Ingreso y costo del lote',
    formula: 'costo total mayor que ingreso',
    minLevel: 'profesional',
  },
  // Compras.
  {
    key: 'compra-total',
    label: 'Total de la compra',
    how: 'Es la suma de los ítems de la compra. Las compras no canceladas del período entran en el gasto de insumos del Resumen.',
    sources: 'Ítems de cada compra',
    formula: 'cantidad x costo unitario de cada ítem, sumados',
    example: '10 bultos a $40.000 y 2 bultos a $55.000 suman $510.000.',
    minLevel: 'profesional',
  },
  {
    key: 'compra-estado',
    label: 'Estado',
    how: 'Una compra cancelada sigue en la lista, pero no cuenta en los gastos ni en el Resumen.',
    sources: 'Compras',
    minLevel: 'profesional',
  },
  // Pérdidas.
  {
    key: 'perdida-valor',
    label: 'Valor estimado',
    how: 'Es lo que calculas que costó cada pérdida. Las pérdidas del mes se suman al total de gastos del Resumen y a la utilidad.',
    sources: 'Finanzas > Pérdidas',
    formula: 'valor estimado de cada pérdida ocurrida en el período, sumados',
    example: 'Tres terneros perdidos a $400.000 cada uno son $1.200.000.',
    minLevel: 'enterprise',
  },
  // Proveedores.
  {
    key: 'proveedores',
    label: 'Proveedores',
    how: 'Esta lista no suma valores por sí sola. Los proveedores son los contactos a los que les registras compras, y esas compras sí cuentan en el gasto de insumos. Aplican a toda la empresa, no a una sede.',
    sources: 'Finanzas > Compras',
    minLevel: 'profesional',
  },
]

function resolve(value: PerPlan | undefined, plan: FinancePlanLevel) {
  if (value === undefined) return undefined
  return typeof value === 'string' ? value : value[plan]
}

/** The text a card shows for `key`, already narrowed to the tenant's plan. */
export function explain(
  key: string,
  plan: FinancePlanLevel,
  calculo?: FinanceSummary['calculo'],
): Explanation | null {
  const e = CALCULATION_ENTRIES.find((x) => x.key === key)
  if (!e) return null
  // The backend publishes how it computes each value (`calculo`), so when it
  // has the field and the entry has no plan-specific note of its own, its
  // wording is the formula: one source of truth that cannot drift from the code.
  const served = e.field && !e.planNote ? calculo?.[e.field]?.formula : undefined
  return {
    key: e.key,
    label: e.label,
    how: e.how,
    sources: resolve(e.sources, plan) ?? '',
    formula: served ?? resolve(e.formula, plan),
    planNote: resolve(e.planNote, plan),
    example: resolve(e.example, plan),
  }
}

/** Several explanations at once, for a card with a table (one per column). */
export function explainAll(keys: string[], plan: FinancePlanLevel): Explanation[] {
  return keys.flatMap((k) => explain(k, plan) ?? [])
}

/** Entries the plan computes, and the ones that start at a higher plan. */
export function splitEntriesByPlan(level: FinancePlanLevel) {
  return {
    included: CALCULATION_ENTRIES.filter((e) => hasLevel(level, e.minLevel)),
    locked: CALCULATION_ENTRIES.filter((e) => !hasLevel(level, e.minLevel)),
  }
}
