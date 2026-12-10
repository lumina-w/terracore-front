import { useId, useState } from 'react'
import { Collapse } from '@/components/molecules/collapse'
import { InfoCard, InfoCardSection } from '@/components/molecules/info-card'
import { Notice } from '@/components/molecules/notice'
import { SectionCard } from '@/components/molecules/section-card'
import { ListPanelTitle } from '@/components/shared/ListPanel'
import { Badge } from '@/components/ui/badge'
import { Icon } from '@/components/ui/icon'
import { TextAction } from '@/components/ui/text-action'
import { colMinWidth } from '@/lib/tableWidths'
import { cn } from '@/lib/utils'
import { explainAll, splitEntriesByPlan } from '@/features/finance/calculationGuide'
import { FINANCE_TABS, hasLevel, type FinanceTabKey } from '@/features/finance/tabs'
import type { FinancePlanLevel } from '@/features/finance/types'
import { CardNote, tdCls, thCls } from '@/features/finance/ui'

const PLAN_LABELS: Record<FinancePlanLevel, string> = {
  semilla: 'Plan Semilla',
  profesional: 'Plan Profesional',
  enterprise: 'Plan Enterprise',
}

interface SourceRow {
  module: string
  ingresos: string
  gastos: string
  patrimonio: string
  minLevel: FinancePlanLevel
}

const SOURCE_ROWS: SourceRow[] = [
  {
    module: 'Finanzas > Ventas',
    ingresos: 'Cantidad × precio unitario en la fecha de la venta',
    gastos: '-',
    patrimonio: '-',
    minLevel: 'semilla',
  },
  {
    module: 'Finanzas > Gastos',
    ingresos: '-',
    gastos: 'Personal (salarios, jornales, contratistas) y otros gastos',
    patrimonio: '-',
    minLevel: 'semilla',
  },
  {
    module: 'Finanzas > Compras',
    ingresos: '-',
    gastos: 'No es gasto al comprar: cuenta al consumirse; los pagos salen de caja',
    patrimonio: 'Al recibirla, cada ítem con insumo entra al inventario',
    minLevel: 'profesional',
  },
  {
    module: 'Finanzas > Pérdidas',
    ingresos: '-',
    gastos: 'Valor estimado de cada pérdida registrada en el período',
    patrimonio: '-',
    minLevel: 'profesional',
  },
  {
    module: 'Animales',
    ingresos: 'Valor de venta de animales dados de baja por venta',
    gastos: 'Precio de compra según fecha de adquisición',
    patrimonio: 'Valor del hato vivo',
    minLevel: 'semilla',
  },
  {
    module: 'Insumos',
    ingresos: '-',
    gastos: 'Salidas de stock fuera de lotes y salud, a su costo unitario',
    patrimonio: 'Valor del inventario actual de insumos',
    minLevel: 'semilla',
  },
  {
    module: 'Salud animal',
    ingresos: '-',
    gastos: 'Insumos consumidos en eventos + costo extra del evento',
    patrimonio: '-',
    minLevel: 'semilla',
  },
  {
    module: 'Cultivos',
    ingresos: '-',
    gastos: 'Costo de siembra + costo de ciclo en el mes de siembra',
    patrimonio: '-',
    minLevel: 'semilla',
  },
  {
    module: 'Producción',
    ingresos: '-',
    gastos: 'Costo de lo vendido de los lotes vendidos en el período',
    patrimonio: 'Valor de la producción en stock',
    minLevel: 'semilla',
  },
  {
    module: 'Herramientas',
    ingresos: '-',
    gastos: 'Mantenimiento de herramientas en el período',
    patrimonio: 'Valor actual de equipos y herramientas',
    minLevel: 'profesional',
  },
]

const TAB_DESCRIPTIONS: Partial<Record<FinanceTabKey, string>> = {
  resumen:
    'Resultado del período, movimiento de caja, saldos por cobrar y por pagar, evolución mes a mes, desglose de ventas y gastos y patrimonio actual. Desde cada cifra puedes abrir «Ver detalle» y «¿Cómo se calcula?».',
  ventas:
    'Registra ventas de lotes de producción (sin superar lo disponible en el lote) o ventas directas, y lleva el control de cobros y abonos parciales.',
  gastos:
    'Registra gastos operativos (servicios, honorarios veterinarios, transporte, salarios, jornales y otros) con pagos totales o parciales.',
  compras:
    'Registra compras de insumos a proveedores activos con sus ítems, estado y pagos. Al recibirla o pagarla, los ítems con insumo entran al inventario.',
  proveedores: 'Directorio de proveedores de toda la empresa para asociar compras y gastos.',
  personal:
    'Registra trabajadores (activos e inactivos) y consulta las horas registradas en Producción, Salud animal y Personal, además del costo de personal.',
  historico:
    'Consulta cierres mensuales guardados o rangos de fechas (7, 90, 180 días o personalizado hasta 366 días) con el resultado del período y el patrimonio al día de hoy.',
  rentabilidad:
    'Analiza por cada lote de producción su ingreso, costo de insumos, mano de obra, otros costos, margen y alertas de sobrecosto, y la utilidad de cada animal vendido y de cada cultivo.',
  perdidas:
    'Registra pérdidas con su valor estimado; se descuentan automáticamente en el total de gastos del período.',
}

interface FormulaGroup {
  id: string
  title: string
  subtitle: string
  keys: string[]
  minLevel: FinancePlanLevel
}

const FORMULA_GROUPS: FormulaGroup[] = [
  {
    id: 'ingresos',
    title: 'Ingresos y ventas',
    subtitle: 'Qué suma a los ingresos del período y cómo se miden cobros y saldos.',
    keys: [
      'ingresos',
      'ingresos-produccion',
      'ingresos-animales',
      'ingresos-tipo',
      'ventas-total',
      'ventas-cobrado',
      'ventas-por-cobrar',
    ],
    minLevel: 'semilla',
  },
  {
    id: 'gastos',
    title: 'Gastos del período',
    subtitle: 'Todo lo que se descuenta de los ingresos según tu plan.',
    keys: [
      'gastos-total',
      'gastos-insumos',
      'gastos-animales',
      'gastos-salud',
      'gastos-cultivos',
      'gastos-produccion',
      'gastos-personal',
      'gastos-otros',
      'gastos-herramientas',
      'perdidas',
      'perdida-valor',
      'gastos-tab-total',
      'gastos-tab-pagado',
      'gastos-tab-por-pagar',
    ],
    minLevel: 'semilla',
  },
  {
    id: 'resultado-caja',
    title: 'Resultado, movimiento de caja y saldos',
    subtitle: 'Diferencia entre utilidad de la operación y dinero que entró o salió.',
    keys: ['utilidad', 'caja-cobros', 'caja-pagos', 'caja-neto', 'saldos-cobrar', 'saldos-pagar'],
    minLevel: 'semilla',
  },
  {
    id: 'patrimonio',
    title: 'Patrimonio actual e histórico',
    subtitle: 'Lo que vale hoy tu finca y cómo se leen los cierres en Histórico.',
    keys: [
      'patrimonio',
      'inventario',
      'herramientas',
      'hato',
      'produccion-stock',
      'entradas-inventario',
      'resultado-periodo',
      'patrimonio-cierre',
    ],
    minLevel: 'semilla',
  },
  {
    id: 'personal',
    title: 'Personal y horas trabajadas',
    subtitle: 'Seguimiento operativo de horas y costo de mano de obra.',
    keys: ['personal-activos', 'personal-horas', 'personal-costo', 'horas-trabajadas'],
    minLevel: 'semilla',
  },
  {
    id: 'lotes-compras',
    title: 'Rentabilidad, compras y proveedores',
    subtitle: 'Margen por lote, animal vendido y cultivo, y efecto de las compras.',
    keys: [
      'lote-ingreso',
      'lote-costo',
      'lote-margen',
      'lote-sobrecosto',
      'animal-utilidad',
      'cultivo-utilidad',
      'compra-total',
      'compra-estado',
      'proveedores',
    ],
    minLevel: 'profesional',
  },
]

function FormulaGroupCard({
  group,
  planLevel,
  includedKeys,
}: {
  group: FormulaGroup
  planLevel: FinancePlanLevel
  includedKeys: Set<string>
}) {
  const [open, setOpen] = useState(false)
  const uid = useId()
  const panelId = `${uid}-panel`
  const items = explainAll(
    group.keys.filter((k) => includedKeys.has(k)),
    planLevel,
  )
  if (items.length === 0) return null

  return (
    <SectionCard
      title={group.title}
      subtitle={group.subtitle}
      divided={open}
      className="min-h-0"
      action={
        <TextAction
          size="xs"
          tone="accent"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((v) => !v)}
          icon={<Icon name="calculator" size={14} />}
        >
          ¿Cómo se calcula?
        </TextAction>
      }
    >
      <Collapse open={open}>
        <div id={panelId} className="p-5">
          <InfoCard>
            {items.map((e) => (
              <InfoCardSection
                key={e.key}
                title={e.label}
                lead={e.how}
                items={[
                  ...(e.formula ? [{ key: 'formula', label: 'Fórmula', content: e.formula }] : []),
                  { key: 'sources', label: 'Viene de', content: e.sources },
                  ...(e.planNote
                    ? [{ key: 'planNote', label: 'En tu plan', content: e.planNote }]
                    : []),
                  ...(e.example ? [{ key: 'example', label: 'Ejemplo', content: e.example }] : []),
                ]}
              />
            ))}
          </InfoCard>
        </div>
      </Collapse>
    </SectionCard>
  )
}

export function ResourcesTab({ planLevel }: { planLevel: FinancePlanLevel }) {
  const showTools = hasLevel(planLevel, 'profesional')
  const guideTabs = FINANCE_TABS.filter(
    (t) => t.key !== 'recursos' && hasLevel(planLevel, t.minLevel),
  )
  const visibleSources = SOURCE_ROWS.filter((row) => hasLevel(planLevel, row.minLevel))
  const visibleGroups = FORMULA_GROUPS.filter((g) => hasLevel(planLevel, g.minLevel))
  const includedKeys = new Set(splitEntriesByPlan(planLevel).included.map((e) => e.key))

  return (
    <div className="space-y-6">
      <Notice tone="brand" icon={<Icon name="book-open" size={16} className="shrink-0" />}>
        Estás viendo el funcionamiento de Finanzas para <strong>{PLAN_LABELS[planLevel]}</strong>.
        Aquí combinas tus registros de Ventas, Gastos y Personal
        {showTools ? ', Compras, Proveedores y Pérdidas' : ''} con los datos que ya cargas en
        Animales, Insumos, Salud animal, Cultivos, Producción{showTools ? ' y Herramientas' : ''}.
      </Notice>

      <div className="space-y-4">
        <ListPanelTitle
          title="Tres cifras que conviene distinguir"
          subtitle="Una venta sin cobrar ya cuenta en el resultado, pero todavía no en tu caja."
        />
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-3">
          <SectionCard
            title="Resultado de la operación"
            subtitle="Ingresos − Total gastos"
            className="min-h-0"
          >
            <div className="p-5">
              <InfoCard>
                <InfoCardSection
                  lead="Mide si vendiste más de lo que gastaste en el período."
                  items={[
                    {
                      key: 'cuando',
                      label: 'Cuándo cuenta',
                      content:
                        'Desde la fecha de la venta o del gasto, aunque todavía falte cobrar o pagar.',
                    },
                    {
                      key: 'insumos',
                      label: 'Insumos',
                      content: 'Cuentan como gasto al consumirse, no al comprarlos.',
                    },
                  ]}
                />
              </InfoCard>
            </div>
          </SectionCard>

          <SectionCard
            title="Movimiento de caja"
            subtitle="Cobros − Pagos reales"
            className="min-h-0"
          >
            <div className="p-5">
              <InfoCard>
                <InfoCardSection
                  lead="Muestra el dinero que efectivamente entró o salió en el período."
                  items={[
                    {
                      key: 'entra',
                      label: 'Entra',
                      content: 'Abonos recibidos de ventas y venta de animales.',
                    },
                    {
                      key: 'sale',
                      label: 'Sale',
                      content: showTools
                        ? 'Pagos realizados a gastos y compras.'
                        : 'Pagos realizados a gastos.',
                    },
                  ]}
                />
              </InfoCard>
            </div>
          </SectionCard>

          <SectionCard title="Patrimonio estimado" subtitle="Lo que tienes hoy" className="min-h-0">
            <div className="p-5">
              <InfoCard>
                <InfoCardSection
                  lead="No cambia con el filtro de período; refleja el valor actual de tus activos."
                  items={[
                    {
                      key: 'incluye',
                      label: 'Incluye',
                      content: showTools
                        ? 'Inventario de insumos, herramientas/equipos, hato vivo y producción en stock.'
                        : 'Inventario de insumos, hato vivo y producción en stock.',
                    },
                  ]}
                />
              </InfoCard>
            </div>
          </SectionCard>
        </div>
      </div>

      <SectionCard
        title="De dónde sale cada cifra"
        subtitle={`Módulos que alimentan Finanzas en ${PLAN_LABELS[planLevel]}`}
        className="min-h-0"
      >
        <CardNote>
          En cualquier tarjeta del Resumen puedes pulsar «¿Cómo se calcula?» para ver la fórmula
          exacta o «Ver detalle» para ir a los registros que forman ese total.
        </CardNote>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr>
                <th className={cn(thCls, colMinWidth('Módulo'))}>Módulo</th>
                <th className={cn(thCls, colMinWidth('Ingresos'))}>Ingresos</th>
                <th className={cn(thCls, colMinWidth('Gastos y caja'))}>Gastos y caja</th>
                <th className={cn(thCls, colMinWidth('Patrimonio'))}>Patrimonio</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visibleSources.map((row) => (
                <tr key={row.module}>
                  <td className={cn(tdCls, 'font-semibold')}>{row.module}</td>
                  <td className={tdCls}>{row.ingresos}</td>
                  <td className={tdCls}>{row.gastos}</td>
                  <td className={tdCls}>{row.patrimonio}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <SectionCard
        title="Qué hace cada pestaña de Finanzas"
        subtitle="Disponibilidad según tu plan y alcance por sede"
        className="min-h-0"
      >
        <div className="divide-y divide-border">
          {guideTabs.map((tab) => {
            const available = hasLevel(planLevel, tab.minLevel)
            const scopeLabel =
              tab.key === 'historico'
                ? 'Mensual por sede / Rango consolidado'
                : tab.facilityScoped
                  ? 'Por sede o consolidado'
                  : 'Siempre consolidado'
            return (
              <div
                key={tab.key}
                className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary">
                    <Icon name={tab.icon} size={18} />
                  </span>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-foreground">{tab.label}</span>
                      <Badge tone={available ? 'success' : 'neutral'} dot={false}>
                        {available ? 'Incluido' : PLAN_LABELS[tab.minLevel]}
                      </Badge>
                      <Badge tone="neutral" dot={false}>
                        {scopeLabel}
                      </Badge>
                    </div>
                    <p className="m-0 text-sm text-muted-foreground">{TAB_DESCRIPTIONS[tab.key]}</p>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </SectionCard>

      <div className="space-y-4">
        <ListPanelTitle
          title="Fórmulas y reglas de cálculo"
          subtitle="Las mismas definiciones que ves en «¿Cómo se calcula?» dentro de cada tarjeta."
        />
        <div className="space-y-4">
          {visibleGroups.map((group) => (
            <FormulaGroupCard
              key={group.id}
              group={group}
              planLevel={planLevel}
              includedKeys={includedKeys}
            />
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
        <SectionCard title="Cómo funcionan las sedes" className="min-h-0">
          <div className="p-5">
            <InfoCard>
              <InfoCardSection
                items={[
                  {
                    key: 'sede',
                    label: 'Vista por sede',
                    content:
                      'Al elegir una sede en la barra superior, Resumen, Ventas, Gastos, Compras, Personal, Rentabilidad, Pérdidas y el Histórico mensual muestran solo los registros de esa sede.',
                  },
                  {
                    key: 'sin-sede',
                    label: 'Registros sin sede',
                    content:
                      'Si un registro no tiene sede asignada, solo aparece en la vista Consolidado.',
                  },
                  {
                    key: 'consolidado',
                    label: 'Siempre consolidado',
                    content:
                      'Proveedores y las consultas por rango de fechas en Histórico (7, 90, 180 días y personalizado) incluyen siempre todas las sedes.',
                  },
                ]}
              />
            </InfoCard>
          </div>
        </SectionCard>

        <SectionCard title="Uso sin conexión" className="min-h-0">
          <div className="p-5">
            <InfoCard>
              <InfoCardSection
                items={[
                  {
                    key: 'consulta',
                    label: 'Consulta offline',
                    content:
                      'Puedes abrir Finanzas y consultar los datos guardados en tu dispositivo aunque no tengas internet.',
                  },
                  {
                    key: 'registro',
                    label: 'Registros y sincronización',
                    content:
                      'Los movimientos que registres sin conexión se guardan localmente y se sincronizan de forma automática cuando recuperes la señal.',
                  },
                ]}
              />
            </InfoCard>
          </div>
        </SectionCard>
      </div>
    </div>
  )
}
