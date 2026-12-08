import { hasLevel } from '@/features/finance/tabs'
import type { FinancePlanLevel, FinanceSummary } from '@/features/finance/types'

/** A text that is the same on every plan, or one that changes with it. */
type PerPlan = string | Partial<Record<FinancePlanLevel, string>>

export interface CalculationEntry {
  key: string
  /** Field of `calculo` in GET /finance/summary/ that describes the same value. */
  field?: string
  label: string
  /** Where the number comes from, in plain words. */
  how: PerPlan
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
    label: 'Ingresos del período',
    how: 'Es lo que vendiste en el período, a su precio real: las ventas registradas en Finanzas > Ventas más los animales que diste de baja por venta. El precio de venta de un lote es solo un estimado y no cuenta como ingreso.',
    sources: 'Finanzas > Ventas y Animales',
    formula:
      'cantidad x precio unitario de cada venta del período + valor de venta de los animales dados de baja en el período',
    example:
      'Vendiste 20 litros de leche a $2.000 y 10 kg de queso a $15.000: $190.000. Si además vendiste un novillo en $3.000.000, los ingresos son $3.190.000, aunque todavía no te hayan pagado.',
    minLevel: 'semilla',
  },
  {
    key: 'ingresos-produccion',
    field: 'ingresos_produccion',
    label: 'Ventas registradas',
    how: 'Las ventas que registraste en Finanzas > Ventas con fecha en el período, salgan o no de un lote.',
    sources: 'Finanzas > Ventas',
    formula: 'cantidad x precio unitario de cada venta, sumados',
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
    label: 'Ingresos por producto',
    how: 'Es el mismo cálculo de los ingresos del período, separado por el producto de cada venta.',
    sources: 'Finanzas > Ventas y Animales',
    formula: 'cantidad x precio unitario, sumado por producto',
    minLevel: 'semilla',
  },
  {
    key: 'gastos-salud',
    field: 'gastos_salud_mes',
    label: 'Gastos salud animal',
    how: 'Lo que costaron los eventos de salud del período: los insumos que consumieron (vacunas, medicamentos, material) y el costo extra escrito en cada evento. Los honorarios veterinarios y otros gastos ligados a un evento se registran en Gastos y cuentan allí, una sola vez.',
    sources: 'Salud animal e Insumos',
    formula: 'insumos consumidos + costo extra de cada evento del período, sumados',
    example:
      'Una vacunación usó $20.000 en vacunas: suma $20.000 aquí. Los $80.000 del veterinario van en Otros gastos.',
    minLevel: 'semilla',
  },
  {
    key: 'gastos-insumos',
    field: 'gastos.insumos',
    label: 'Insumos consumidos',
    how: 'Los insumos que salieron del stock en el período sin ir a un lote ni a un evento de salud (por ejemplo, el alimento del día), a su costo unitario. Comprar insumos no es un gasto: es un pago, y el insumo queda en el inventario hasta que se consume.',
    sources: 'Insumos (salidas de stock)',
    formula: 'cantidad que salió x costo unitario del insumo, sumados',
    example:
      'Compraste $300.000 de alimento: salen de caja cuando los pagas. Si este mes consumiste $60.000 fuera de un lote, este gasto es $60.000.',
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
    label: 'Costo de lo vendido',
    how: 'Lo que costó producir las unidades que vendiste en el período. El costo de un lote son los insumos que consumió, su costo adicional y los gastos ligados a él; ese costo espera en el lote hasta que se vende.',
    sources: 'Producción, Insumos, Gastos y Ventas',
    formula:
      'unidades vendidas x (costo total del lote / cantidad producida), por cada venta de un lote',
    example:
      'Un lote de 100 litros costó $100.000 ($1.000 por litro). Si vendiste 40 litros, el costo de lo vendido es $40.000.',
    minLevel: 'semilla',
  },
  {
    key: 'gastos-personal',
    field: 'gastos.personal',
    label: 'Gastos de personal',
    how: 'Salarios, jornales y pagos a contratistas con fecha en el período que no están ligados a un lote. Las horas que registras en Personal no suman aparte: el pago ya cuenta aquí.',
    sources: 'Finanzas > Gastos',
    formula: 'valor de cada gasto de personal del período, sumados',
    minLevel: 'semilla',
  },
  {
    key: 'gastos-otros',
    field: 'gastos.otros',
    label: 'Otros gastos',
    how: 'Servicios veterinarios, diagnóstico, transporte, hospitalización y gastos generales del período que no están ligados a un lote.',
    sources: 'Finanzas > Gastos',
    formula: 'valor de cada gasto del período que no es de personal, sumados',
    minLevel: 'semilla',
  },
  {
    key: 'gastos-herramientas',
    field: 'gastos.herramientas',
    label: 'Mantenimiento de herramientas',
    how: 'La suma del costo de cada mantenimiento de herramientas registrado con fecha en el mes.',
    sources: 'Herramientas',
    formula: 'costo de cada mantenimiento de herramientas del mes, sumados',
    minLevel: 'profesional',
  },
  {
    key: 'perdidas',
    field: 'perdidas',
    label: 'Pérdidas',
    how: 'El valor estimado de lo que perdiste en el mes (mortalidad, desperdicio, robo, clima). Ya van incluidas en el total de gastos: no se suman otra vez.',
    sources: 'Finanzas > Pérdidas',
    formula: 'valor estimado de cada pérdida ocurrida en el mes, sumados',
    minLevel: 'profesional',
  },
  {
    key: 'costos-fijos',
    field: 'costos_fijos',
    label: 'Costos fijos',
    how: 'Lo que pagas aunque la producción cambie: salarios, gastos generales y mantenimiento de herramientas del mes. Es una parte del total de gastos: no se suma otra vez.',
    sources: 'Finanzas > Personal, Gastos y Herramientas',
    formula: 'salarios + gastos generales + mantenimiento de herramientas del mes',
    minLevel: 'enterprise',
  },
  {
    key: 'costos-variables',
    field: 'costos_variables',
    label: 'Costos variables',
    how: 'El resto de los gastos del mes, los que suben o bajan con la producción (animales, cultivos, salud, insumos, lotes, jornales y servicios), sin las pérdidas. Es una parte del total de gastos: no se suma otra vez.',
    sources: 'Finanzas > Resumen',
    formula: 'total de gastos - costos fijos - pérdidas',
    minLevel: 'enterprise',
  },
  {
    key: 'gastos-total',
    field: 'gastos.total',
    label: 'Total gastos',
    how: {
      semilla:
        'Todo lo que se descuenta de los ingresos del período: compra de animales, insumos consumidos, salud, cultivos, costo de lo vendido, personal y otros gastos.',
      profesional:
        'Todo lo que se descuenta de los ingresos del período: compra de animales, insumos consumidos, salud, cultivos, costo de lo vendido, personal, otros gastos y mantenimiento de herramientas.',
      enterprise:
        'Todo lo que se descuenta de los ingresos del período: compra de animales, insumos consumidos, salud, cultivos, costo de lo vendido, personal, otros gastos, mantenimiento de herramientas y pérdidas.',
    },
    sources: {
      semilla: 'Animales, Insumos, Salud animal, Cultivos, Producción y Finanzas > Gastos',
      profesional:
        'Animales, Insumos, Salud animal, Cultivos, Producción, Herramientas y Finanzas > Gastos',
      enterprise:
        'Animales, Insumos, Salud animal, Cultivos, Producción, Herramientas y Finanzas > Gastos y Pérdidas',
    },
    formula: {
      semilla:
        'animales + insumos consumidos + salud + cultivos + costo de lo vendido + personal + otros gastos',
      profesional:
        'animales + insumos consumidos + salud + cultivos + costo de lo vendido + personal + otros gastos + mantenimiento de herramientas',
      enterprise:
        'animales + insumos consumidos + salud + cultivos + costo de lo vendido + personal + otros gastos + mantenimiento de herramientas + pérdidas',
    },
    minLevel: 'semilla',
  },
  {
    key: 'utilidad',
    field: 'utilidad_estimada',
    label: 'Resultado de la operación',
    how: 'Lo que te queda de lo que vendiste en el período después de descontar el costo de lo vendido y los gastos del período. No es la caja: una venta sin cobrar suma aquí y no en el movimiento de caja.',
    sources:
      'Finanzas > Ventas, Finanzas > Gastos, Animales, Cultivos, Insumos, Salud animal y Producción',
    formula: 'ingresos del período - total gastos del período',
    example: 'Ingresos de $1.000.000 y gastos de $400.000 dan un resultado de $600.000.',
    minLevel: 'semilla',
  },
  {
    key: 'caja-cobros',
    field: 'caja.cobros',
    label: 'Cobros',
    how: 'El dinero que entró en el período: los abonos y pagos que recibiste de tus ventas, y la venta de los animales que salieron.',
    sources: 'Finanzas > Ventas (cobros) y Animales',
    formula: 'cobros con fecha en el período + venta de animales dados de baja en el período',
    minLevel: 'semilla',
  },
  {
    key: 'caja-pagos',
    field: 'caja.pagos',
    label: 'Pagos',
    how: {
      semilla: 'El dinero que salió en el período: lo que pagaste de tus gastos, parcial o total.',
      profesional:
        'El dinero que salió en el período: lo que pagaste de tus gastos y compras, parcial o total.',
      enterprise:
        'El dinero que salió en el período: lo que pagaste de tus gastos y compras, parcial o total.',
    },
    sources: {
      semilla: 'Finanzas > Gastos (pagos)',
      profesional: 'Finanzas > Gastos y Compras (pagos)',
      enterprise: 'Finanzas > Gastos y Compras (pagos)',
    },
    formula: 'pagos con fecha en el período, sumados',
    minLevel: 'semilla',
  },
  {
    key: 'caja-neto',
    field: 'caja.neto',
    label: 'Movimiento de caja',
    how: 'Cuánto dinero entró menos cuánto salió en el período. Si compras $300.000 de alimento y pagas hoy, salen de caja hoy, aunque el alimento se consuma después.',
    sources: {
      semilla: 'Finanzas > Ventas (cobros), Finanzas > Gastos (pagos) y Animales',
      profesional: 'Finanzas > Ventas (cobros), Finanzas > Gastos y Compras (pagos) y Animales',
      enterprise: 'Finanzas > Ventas (cobros), Finanzas > Gastos y Compras (pagos) y Animales',
    },
    formula: 'cobros - pagos del período',
    minLevel: 'semilla',
  },
  {
    key: 'saldos-cobrar',
    field: 'saldos.por_cobrar',
    label: 'Por cobrar',
    how: 'Lo que te deben de las ventas registradas hasta el último día del período.',
    sources: 'Finanzas > Ventas',
    formula: 'total de cada venta - lo cobrado, sumados',
    minLevel: 'semilla',
  },
  {
    key: 'saldos-pagar',
    field: 'saldos.por_pagar',
    label: 'Por pagar',
    how: {
      semilla: 'Lo que debes de tus gastos registrados hasta el último día del período.',
      profesional:
        'Lo que debes de tus gastos y compras (sin las canceladas) hasta el último día del período.',
      enterprise:
        'Lo que debes de tus gastos y compras (sin las canceladas) hasta el último día del período.',
    },
    sources: {
      semilla: 'Finanzas > Gastos',
      profesional: 'Finanzas > Gastos y Compras',
      enterprise: 'Finanzas > Gastos y Compras',
    },
    formula: {
      semilla: 'valor de cada gasto - lo pagado, sumados',
      profesional: 'valor de cada gasto o compra - lo pagado, sumados',
      enterprise: 'valor de cada gasto o compra - lo pagado, sumados',
    },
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
    key: 'produccion-stock',
    field: 'valor_produccion',
    label: 'Producción en stock',
    how: 'El costo de producción de las unidades que aún tienes disponibles hoy en tus lotes. Es una foto de hoy.',
    sources: 'Producción',
    formula: 'unidades disponibles de cada lote × costo por unidad del lote, sumados',
    minLevel: 'semilla',
  },
  {
    key: 'horas-trabajadas',
    field: 'horas_trabajadas',
    label: 'Horas registradas',
    how: 'Suma de las horas trabajadas registradas en Producción y Salud Animal durante el período. Es un dato informativo: no suma aparte en gastos.',
    sources: 'Producción y Salud Animal',
    formula: 'horas de los lotes de producción + horas de los eventos de salud del período',
    minLevel: 'semilla',
  },
  {
    key: 'entradas-inventario',
    field: 'entradas_inventario',
    label: 'Entradas de inventario',
    how: 'Valor de las entradas de insumos al stock en el período. Es un dato informativo: solo cuenta como gasto cuando el insumo se consume.',
    sources: 'Insumos',
    formula: 'cantidad ingresada × costo unitario en cada entrada del período',
    minLevel: 'semilla',
  },
  {
    key: 'patrimonio',
    field: 'patrimonio_estimado',
    label: 'Total patrimonio',
    how: {
      semilla:
        'Es el valor de lo que tienes registrado hoy en inventario de insumos, hato y producción en stock.',
      profesional:
        'Es el valor de lo que tienes registrado hoy en inventario de insumos, herramientas, hato y producción en stock.',
      enterprise:
        'Es el valor de lo que tienes registrado hoy en inventario de insumos, herramientas, hato y producción en stock.',
    },
    sources: {
      semilla: 'Insumos, Animales y Producción',
      profesional: 'Insumos, Herramientas, Animales y Producción',
      enterprise: 'Insumos, Herramientas, Animales y Producción',
    },
    formula: {
      semilla: 'valor inventario insumos + valor del hato + producción en stock',
      profesional:
        'valor inventario insumos + valor herramientas + valor del hato + producción en stock',
      enterprise:
        'valor inventario insumos + valor herramientas + valor del hato + producción en stock',
    },
    example: {
      semilla: 'Inventario $500.000 + hato $2.000.000 + producción $300.000 = $2.800.000.',
      profesional:
        'Inventario $500.000 + herramientas $300.000 + hato $2.000.000 + producción $300.000 = $3.100.000.',
      enterprise:
        'Inventario $500.000 + herramientas $300.000 + hato $2.000.000 + producción $300.000 = $3.100.000.',
    },
    minLevel: 'semilla',
  },
  // Histórico: the same rules, read on the closed period.
  {
    key: 'resultado-periodo',
    label: 'Resultado del período',
    how: 'Los ingresos y gastos se calcularon con las mismas reglas del Resumen, pero sobre las fechas de este período. Es una foto guardada al generarlo.',
    sources: {
      semilla: 'Finanzas > Ventas y Gastos, Animales, Cultivos, Insumos, Salud animal y Producción',
      profesional:
        'Finanzas > Ventas y Gastos, Animales, Cultivos, Insumos, Salud animal, Producción y Herramientas',
      enterprise:
        'Finanzas > Ventas, Gastos y Pérdidas, Animales, Cultivos, Insumos, Salud animal, Producción y Herramientas',
    },
    formula: 'utilidad neta = ingresos - gastos del período',
    example: 'Ingresos de $1.000.000 y gastos de $400.000 dan una utilidad neta de $600.000.',
    minLevel: 'semilla',
  },
  {
    key: 'patrimonio-cierre',
    label: 'Patrimonio al día de hoy',
    how: 'Valor actual de insumos, herramientas (según tu plan), hato y producción en stock. No se ve afectado por los filtros de período.',
    sources: {
      semilla: 'Insumos, Animales y Producción',
      profesional: 'Insumos, Herramientas, Animales y Producción',
      enterprise: 'Insumos, Herramientas, Animales y Producción',
    },
    formula: {
      semilla: 'valor inventario insumos + valor del hato + producción en stock',
      profesional:
        'valor inventario insumos + valor herramientas + valor del hato + producción en stock',
      enterprise:
        'valor inventario insumos + valor herramientas + valor del hato + producción en stock',
    },
    minLevel: 'semilla',
  },
  // Rentabilidad por lote.
  {
    key: 'lote-ingreso',
    label: 'Ingreso',
    how: 'Lo que vendiste del lote en Finanzas > Ventas. Mientras no tenga ventas, se muestra lo que valdría al precio de venta estimado del lote.',
    sources: 'Finanzas > Ventas y Producción',
    formula: 'total de las ventas del lote (o cantidad x precio estimado si no tiene ventas)',
    minLevel: 'semilla',
  },
  {
    key: 'lote-costo',
    label: 'Costo de insumos, mano de obra, otros costos y costo total',
    how: 'Los insumos son lo que costaron los que usó el lote, a su costo unitario. Mano de obra son los salarios, jornales y contratistas ligados al lote en Gastos. Otros costos es el costo extra del lote más los demás gastos ligados a él. El costo total suma todo; dividido por la cantidad producida da el costo por unidad.',
    sources: 'Producción, Insumos y Finanzas > Gastos',
    formula: 'insumos + mano de obra ligada + costo extra + otros gastos ligados',
    minLevel: 'semilla',
  },
  {
    key: 'lote-margen',
    label: 'Margen y margen %',
    how: 'Lo que te queda del lote después de descontar el costo. El porcentaje te dice cuánto de cada peso vendido es ganancia.',
    sources: 'Finanzas > Ventas, Producción, Insumos y Finanzas > Gastos',
    formula: 'margen = ingreso - costo total; margen % = margen / ingreso x 100',
    example: 'Ingreso $500.000 y costo $350.000: margen $150.000, que es el 30%.',
    minLevel: 'semilla',
  },
  {
    key: 'lote-sobrecosto',
    label: 'Alerta de sobrecosto',
    how: 'Se marca cuando el costo total del lote es mayor que su ingreso, es decir, cuando el lote dejó pérdida.',
    sources: 'Finanzas > Ventas, Producción, Insumos y Finanzas > Gastos',
    formula: 'costo total mayor que ingreso',
    minLevel: 'semilla',
  },
  // Rentabilidad por animal y por cultivo.
  {
    key: 'animal-utilidad',
    label: 'Utilidad por animal vendido',
    how: 'Solo aparecen los animales que salieron por venta. A su valor de venta se le resta lo que costó comprarlo y el costo directo de sus eventos de salud: insumos aplicados, costo extra y la parte de los gastos ligados a esos eventos. No incluye alimentación ni producción, que no se ligan a un animal.',
    sources: 'Animales, Salud animal y Finanzas > Gastos',
    formula:
      'utilidad = valor de venta - precio de compra - costo de salud; margen % = utilidad / valor de venta x 100',
    minLevel: 'profesional',
  },
  {
    key: 'cultivo-utilidad',
    label: 'Utilidad por cultivo',
    how: 'De toda la vida del cultivo: lo que vendiste de sus lotes menos el costo de siembra, el de mantenimiento y los insumos que usaron sus lotes.',
    sources: 'Cultivos, Producción, Insumos y Finanzas > Ventas',
    formula:
      'utilidad = ventas de sus lotes - siembra - mantenimiento - insumos; margen % = utilidad / ventas x 100',
    minLevel: 'profesional',
  },
  // Compras.
  {
    key: 'compra-total',
    label: 'Total de la compra',
    how: 'Es la suma de los ítems de la compra. Comprar no es un gasto: lo pagado sale de caja en la fecha de cada pago y lo que falta queda por pagar. Al recibirla, cada ítem con insumo entra al inventario a su costo.',
    sources: 'Finanzas > Compras',
    formula: 'cantidad x costo unitario de cada ítem, sumados',
    example: '10 bultos a $40.000 y 2 bultos a $55.000 suman $510.000.',
    minLevel: 'semilla',
  },
  {
    key: 'compra-estado',
    label: 'Estado',
    how: 'Recibida o pagada, la compra deja su entrada en el inventario. Pagada registra el pago de lo que faltaba. Una compra cancelada sigue en la lista, pero no queda por pagar.',
    sources: 'Finanzas > Compras',
    minLevel: 'semilla',
  },
  // Pérdidas.
  {
    key: 'perdida-valor',
    label: 'Valor estimado',
    how: 'Es lo que calculas que costó cada pérdida. Las pérdidas del mes se suman al total de gastos del Resumen y a la utilidad.',
    sources: 'Finanzas > Pérdidas',
    formula: 'valor estimado de cada pérdida ocurrida en el período, sumados',
    example: 'Tres terneros perdidos a $400.000 cada uno son $1.200.000.',
    minLevel: 'profesional',
  },
  // Proveedores.
  {
    key: 'proveedores',
    label: 'Proveedores',
    how: 'Esta lista no suma valores por sí sola. Los proveedores son los contactos a los que les registras compras y gastos. Aplican a toda la empresa, no a una sede.',
    sources: 'Finanzas > Compras',
    minLevel: 'semilla',
  },
  // KPIs de Ventas.
  {
    key: 'ventas-total',
    label: 'Total vendido',
    how: 'Suma todas las ventas registradas en el período seleccionado, sin importar si ya fueron cobradas o tienen saldo pendiente.',
    sources: 'Finanzas > Ventas',
    formula: 'suma de (cantidad x precio unitario) de cada venta con fecha en el período',
    example: 'Dos ventas en el mes de $200.000 y $150.000 dan $350.000 vendidos.',
    minLevel: 'semilla',
  },
  {
    key: 'ventas-cobrado',
    label: 'Cobrado',
    how: 'Es la parte del total vendido en el período que ya recibiste en pagos registrados sobre esas ventas.',
    sources: 'Finanzas > Ventas y abonos registrados',
    formula: 'total vendido en el período - saldo por cobrar de esas ventas',
    example: 'Si vendiste $350.000 y te deben $100.000, lo cobrado es $250.000.',
    minLevel: 'semilla',
  },
  {
    key: 'ventas-por-cobrar',
    label: 'Por cobrar',
    how: 'Lo que todavía te deben los clientes por las ventas registradas en el período seleccionado.',
    sources: 'Finanzas > Ventas y abonos registrados',
    formula: 'suma de (total de la venta - abonos recibidos) de cada venta del período',
    example: 'Una venta de $200.000 con un abono de $120.000 deja $80.000 por cobrar.',
    minLevel: 'semilla',
  },
  // KPIs de Gastos.
  {
    key: 'gastos-tab-total',
    label: 'Total gastado',
    how: 'Suma todos los gastos generales, de personal, veterinarios o de transporte registrados con fecha en el período seleccionado.',
    sources: 'Finanzas > Gastos',
    formula: 'suma del valor de cada gasto con fecha en el período',
    example: 'Un jornal de $80.000 y un flete de $120.000 suman $200.000.',
    minLevel: 'semilla',
  },
  {
    key: 'gastos-tab-pagado',
    label: 'Pagado',
    how: 'Es la parte del total gastado en el período que ya pagaste mediante abonos o pagos completos registrados.',
    sources: 'Finanzas > Gastos y pagos registrados',
    formula: 'total gastado en el período - saldo por pagar de esos gastos',
    example: 'De $200.000 en gastos con $50.000 pendientes, lo pagado es $150.000.',
    minLevel: 'semilla',
  },
  {
    key: 'gastos-tab-por-pagar',
    label: 'Por pagar',
    how: 'El saldo que queda pendiente por pagar de los gastos registrados en el período seleccionado.',
    sources: 'Finanzas > Gastos y pagos registrados',
    formula: 'suma de (valor del gasto - pagos realizados) de cada gasto del período',
    example: 'Un gasto de $120.000 con un abono de $70.000 deja $50.000 por pagar.',
    minLevel: 'semilla',
  },
  // KPIs de Personal.
  {
    key: 'personal-activos',
    label: 'Personal activo',
    how: 'Cuenta los trabajadores marcados como activos sobre el total de trabajadores registrados.',
    sources: 'Finanzas > Personal (Trabajadores)',
    formula: 'cantidad de trabajadores con estado activo',
    example: 'De 5 trabajadores registrados, si 1 está inactivo, muestra 4 activos.',
    minLevel: 'semilla',
  },
  {
    key: 'personal-horas',
    label: 'Horas registradas',
    how: 'Suma las horas de trabajo registradas en Producción, Salud animal y Finanzas > Personal dentro del período seleccionado. Sirven para seguimiento operativo y no se vuelven a sumar como gasto.',
    sources: 'Producción, Salud animal y Finanzas > Personal',
    formula:
      'suma de horas de Producción, Salud animal y registros de Personal con fecha en el período',
    example: 'Tres registros de 8, 6 y 4 horas suman 18 horas en el período.',
    minLevel: 'semilla',
  },
  {
    key: 'personal-costo',
    label: 'Costo de personal',
    how: 'Suma los pagos de salarios, jornales y contratistas registrados en Finanzas > Gastos dentro del período seleccionado.',
    sources: 'Finanzas > Gastos (categorías de personal)',
    formula: 'suma de gastos de salario, jornal y contratista con fecha en el período',
    example: 'Dos pagos de salario de $600.000 y un jornal de $80.000 suman $1.280.000.',
    minLevel: 'semilla',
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
    how: resolve(e.how, plan) ?? '',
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
