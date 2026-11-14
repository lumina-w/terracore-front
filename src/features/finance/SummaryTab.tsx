import type React from 'react'
import { useState } from 'react'
import { DonutPlaceholder } from '@/components/molecules/chart-placeholders'
import { DonutChart, type DonutChartSlice } from '@/components/molecules/donut-chart'
import { EmptyState } from '@/components/molecules/empty-state'
import {
  KpiCard,
  KpiDistribution,
  KpiEmpty,
  type KpiDistributionItem,
} from '@/components/molecules/kpi-card'
import type { KpiStatus } from '@/components/molecules/kpiStatus'
import { SectionCard } from '@/components/molecules/section-card'
import { SummaryCards } from '@/components/molecules/summary-cards'
import { DatePickerInput } from '@/components/shared/form-fields'
import { Chip } from '@/components/ui/chip'
import { Icon } from '@/components/ui/icon'
import { capitalize } from '@/lib/chartColors'
import { TableSkeleton } from '@/components/ui/skeleton'
import { useFinanceSummary } from '@/hooks/useFinance'
import { CalcExplainer } from './CalcExplainer'
import { explain } from './calculationGuide'
import { FigureDetailModal, type OpenTarget } from './FigureDetailModal'
import { fmtMoney, fmtMoneyShort, productLabel, todayISO } from './format'
import type { DetailFigure } from './moneyTypes'
import { PERIODS, periodRange, type PeriodKey } from './summaryPeriod'
import { hasLevel } from './tabs'
import { AmountRow, CardNote, NotComputedRow, StateMessage } from './ui'
import type { FinancePlanLevel, FinanceSummary } from './types'

/** Colours of the two sides of a balance, the same as the Panel's finance card. */
const IN = { chipClass: 'bg-success-100 text-success-foreground', barClass: 'bg-success' }
const OUT = { chipClass: 'bg-destructive-100 text-destructive-900', barClass: 'bg-destructive' }

/** "Lo que entra" against "lo que sale" as the bar and chips of a `KpiCard`. */
function balanceItems(
  inLabel: string,
  inValue: number,
  outLabel: string,
  outValue: number,
): KpiDistributionItem[] {
  return [
    {
      key: 'in',
      label: inLabel,
      count: fmtMoney(inValue),
      value: inValue,
      icon: <Icon name="arrow-down-left" size={15} />,
      ...IN,
    },
    {
      key: 'out',
      label: outLabel,
      count: fmtMoney(outValue),
      value: outValue,
      icon: <Icon name="arrow-up-right" size={15} />,
      ...OUT,
    },
  ]
}

function FinanceKpi({
  calculo,
  label,
  value,
  sub,
  icon,
  status,
  explainKey,
  plan,
  children,
}: {
  label: string
  value: number
  sub?: React.ReactNode
  icon: string
  status: KpiStatus
  explainKey?: string
  plan: FinancePlanLevel
  calculo?: FinanceSummary['calculo']
  children?: React.ReactNode
}) {
  return (
    <KpiCard
      label={label}
      value={fmtMoney(value)}
      sub={sub}
      icon={<Icon name={icon} size={20} />}
      status={status}
    >
      {children}
      {explainKey && <CalcExplainer items={[explain(explainKey, plan, calculo)]} />}
    </KpiCard>
  )
}

/** Secondary text under an amount row, for what the amount does or does not include. */
function RowHint({ children }: { children: React.ReactNode }) {
  return <p className="px-5 pb-3 -mt-1 text-xs text-muted-foreground">{children}</p>
}

/** The result in one plain line, so the card reads without knowing the terms. */
function resultSentence(ingresos: number, gastos: number, resultado: number): string {
  if (ingresos === 0 && gastos === 0) return 'Sin ventas ni gastos en el período'
  if (resultado > 0) return 'Ganaste: vendiste más de lo que gastaste'
  if (resultado < 0) return 'Perdiste: gastaste más de lo que vendiste'
  return 'Vendiste lo mismo que gastaste'
}

/** Icon and colours of each expense category, in the Gastos card. */
const EXPENSE_LOOK: Record<string, Pick<KpiDistributionItem, 'icon' | 'chipClass' | 'barClass'>> = {
  animales: {
    icon: <Icon name="beef" size={15} />,
    chipClass: 'bg-animal-bovino text-animal-bovino-foreground',
    barClass: 'bg-animal-bovino-foreground',
  },
  insumos: {
    icon: <Icon name="package" size={15} />,
    chipClass: 'bg-supply-alimento text-supply-alimento-foreground',
    barClass: 'bg-supply-alimento-foreground',
  },
  salud: {
    icon: <Icon name="syringe" size={15} />,
    chipClass: 'bg-supply-vacuna text-supply-vacuna-foreground',
    barClass: 'bg-supply-vacuna-foreground',
  },
  cultivos: {
    icon: <Icon name="sprout" size={15} />,
    chipClass: 'bg-crop-hortalizas text-crop-hortalizas-foreground',
    barClass: 'bg-crop-hortalizas-foreground',
  },
  'costo de ventas': {
    icon: <Icon name="trending-up" size={15} />,
    chipClass: 'bg-primary-50 text-primary',
    barClass: 'bg-primary',
  },
  trabajadores: {
    icon: <Icon name="hard-hat" size={15} />,
    chipClass: 'bg-info-100 text-info-foreground',
    barClass: 'bg-info',
  },
  herramientas: {
    icon: <Icon name="wrench" size={15} />,
    chipClass: 'bg-supply-combustible text-supply-combustible-foreground',
    barClass: 'bg-supply-combustible-foreground',
  },
  'por pérdidas': {
    icon: <Icon name="trending-down" size={15} />,
    ...OUT,
  },
  otros: {
    icon: <Icon name="receipt" size={15} />,
    chipClass: 'bg-muted text-foreground',
    barClass: 'bg-muted-foreground',
  },
}

/**
 * A breakdown as a donut, or the empty state when it has nothing to draw. A slice
 * with records behind it opens them from its legend entry.
 */
function BreakdownDonut({
  slices,
  total,
  totalLabel,
  emptyTitle,
  emptyDescription,
}: {
  slices: DonutChartSlice[]
  total: number
  totalLabel: string
  emptyTitle: string
  emptyDescription: string
}) {
  const shown = slices.filter((s) => s.value > 0).sort((a, b) => b.value - a.value)
  if (shown.length === 0) {
    return (
      <EmptyState
        icon="chart-pie"
        title={emptyTitle}
        description={emptyDescription}
        illustration={<DonutPlaceholder />}
        className="flex-1 justify-center"
      />
    )
  }
  return (
    <DonutChart
      slices={shown}
      total={fmtMoneyShort(total)}
      totalLabel={totalLabel}
      formatValue={fmtMoney}
      formatCenter={fmtMoneyShort}
    />
  )
}

/**
 * Resumen: the result of the operation, the cash movement and the balances
 * still owed, for the facility in the header and the period chosen here. Every
 * total that has records behind it opens them, and each record opens its source.
 */
export function SummaryTab({
  summary,
  onOpenRecord,
  initialDetail = null,
  trend,
}: {
  summary: FinanceSummary
  onOpenRecord?: (target: OpenTarget, from: DetailFigure) => void
  /** The figure to reopen when the user comes back from one of its records. */
  initialDetail?: DetailFigure | null
  /** The month-by-month chart (`FinanceTrendCard`). */
  trend?: React.ReactNode
}) {
  const [period, setPeriod] = useState<PeriodKey>('month')
  const [custom, setCustom] = useState({ from: '', to: '' })
  const today = todayISO()
  const range = periodRange(period, today, custom)

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-3 flex-wrap">
          <div role="group" aria-label="Período del resumen" className="flex flex-wrap gap-2">
            {PERIODS.map((p) => (
              <Chip key={p.id} active={period === p.id} onClick={() => setPeriod(p.id)}>
                {p.label}
              </Chip>
            ))}
          </div>
          {period === 'custom' && (
            <div className="inline-flex items-center gap-2 flex-wrap">
              <DatePickerInput
                value={custom.from}
                max={today}
                ariaLabel="Desde"
                onChange={(from) => setCustom((c) => ({ ...c, from }))}
              />
              <span className="text-sm text-muted-foreground">→</span>
              <DatePickerInput
                value={custom.to}
                max={today}
                ariaLabel="Hasta"
                onChange={(to) => setCustom((c) => ({ ...c, to }))}
              />
            </div>
          )}
        </div>
      </div>
      {period === 'month' ? (
        <SummaryBody
          summary={summary}
          onOpenRecord={onOpenRecord}
          initialDetail={initialDetail}
          trend={trend}
        />
      ) : range ? (
        <RangedSummary range={range} onOpenRecord={onOpenRecord} trend={trend} />
      ) : (
        <StateMessage>Elige las dos fechas del período.</StateMessage>
      )}
    </div>
  )
}

function RangedSummary({
  range,
  onOpenRecord,
  trend,
}: {
  range: { start: string; end: string }
  onOpenRecord?: (target: OpenTarget, from: DetailFigure) => void
  trend?: React.ReactNode
}) {
  const { summary, loading, error } = useFinanceSummary(range)
  if (loading && !summary) return <TableSkeleton rows={4} label="Calculando el período…" />
  if (error || !summary) {
    return (
      <StateMessage tone="error">
        No se pudo calcular el período{error ? `: ${error}` : '.'}
      </StateMessage>
    )
  }
  return <SummaryBody summary={summary} onOpenRecord={onOpenRecord} trend={trend} />
}

function SummaryBody({
  summary,
  onOpenRecord,
  initialDetail = null,
  trend,
}: {
  summary: FinanceSummary
  /** `from` is the figure the record was opened from, to come back to it. */
  onOpenRecord?: (target: OpenTarget, from: DetailFigure) => void
  initialDetail?: DetailFigure | null
  trend?: React.ReactNode
}) {
  const [detail, setDetail] = useState<DetailFigure | null>(initialDetail)
  const open = (figure: DetailFigure) => () => setDetail(figure)
  const caja = summary.caja ?? null
  const saldos = summary.saldos ?? null
  const plan = summary.plan_level
  const calculo = summary.calculo
  const gastos = summary.gastos ?? null
  const isEnterprise = summary.plan_level === 'enterprise'
  // Herramientas is not part of Semilla: the backend sends `herramientas_aplica`
  // false there and already leaves the value out of the equity total.
  const showTools = summary.herramientas_aplica ?? hasLevel(summary.plan_level, 'profesional')
  const patrimonio = summary.patrimonio_estimado
  const perdidas = summary.perdidas ?? 0
  const ingresos = summary.ingresos_mes
  const totalGastos = gastos ? gastos.total : summary.gastos_salud_mes
  const resultado = summary.utilidad_estimada
  const ingresosDetalle = Object.entries(summary.ingresos_detalle ?? {}).sort(
    ([, a], [, b]) => b - a,
  )

  // Where the expenses went, as the donut's slices. The names are the short ones of
  // the chart; the rows of "Gastos detallados" below keep the full ones.
  const expenseSlices: DonutChartSlice[] = gastos
    ? [
        { name: 'animales', value: gastos.animales ?? 0 },
        { name: 'insumos', value: gastos.insumos },
        {
          name: 'salud',
          value: gastos.salud,
          onSelect: open('salud'),
          selectLabel: 'Ver gastos de salud',
        },
        { name: 'cultivos', value: gastos.cultivos ?? 0 },
        {
          name: 'costo de ventas',
          value: gastos.produccion,
          onSelect: open('costo_ventas'),
          selectLabel: 'Ver el costo de lo vendido',
        },
        {
          name: 'trabajadores',
          value: gastos.personal ?? 0,
          onSelect: open('personal'),
          selectLabel: 'Ver gastos de personal',
        },
        {
          name: 'otros',
          value: gastos.otros ?? 0,
          onSelect: open('otros_gastos'),
          selectLabel: 'Ver otros gastos',
        },
        ...(showTools ? [{ name: 'herramientas', value: gastos.herramientas ?? 0 }] : []),
        // On Enterprise the losses are part of the total.
        ...(isEnterprise ? [{ name: 'por pérdidas', value: perdidas }] : []),
      ]
    : [{ name: 'salud', value: summary.gastos_salud_mes, onSelect: open('salud') }]
  const biggest = [...expenseSlices].sort((a, b) => b.value - a.value)[0]

  const productSlices: DonutChartSlice[] = ingresosDetalle.map(([tipo, valor]) => ({
    name: productLabel(tipo),
    value: valor,
  }))
  const incomeSlices: DonutChartSlice[] = [
    {
      name: 'ventas',
      value: summary.ingresos_produccion ?? 0,
      onSelect: open('ventas'),
      selectLabel: 'Ver las ventas',
    },
    { name: 'animales vendidos', value: summary.ingresos_animales ?? 0 },
  ]

  return (
    <div className="space-y-6">
      {/* At a glance: the three figures of the period and, under them, where each
          comes from. "Ver resumen" unfolds the chips of every card. */}
      <SummaryCards columns={3}>
        {(openCards) => (
          <>
            <FinanceKpi
              label="Ingresos del período"
              value={ingresos}
              sub="Lo vendido, cobrado o no"
              icon="trending-up"
              status={{ kind: 'good', count: ingresos }}
              explainKey="ingresos"
              plan={plan}
              calculo={calculo}
            >
              <KpiDistribution
                open={openCards}
                label="De dónde salen los ingresos"
                empty={<KpiEmpty>Sin ventas en el período</KpiEmpty>}
                items={[
                  {
                    key: 'ventas',
                    label: 'Ventas',
                    count: fmtMoney(summary.ingresos_produccion ?? ingresos),
                    value: summary.ingresos_produccion ?? ingresos,
                    icon: <Icon name="hand-coins" size={15} />,
                    ...IN,
                  },
                  {
                    key: 'animales',
                    label: 'Animales vendidos',
                    count: fmtMoney(summary.ingresos_animales ?? 0),
                    value: summary.ingresos_animales ?? 0,
                    icon: <Icon name="beef" size={15} />,
                    chipClass: 'bg-info-100 text-info-foreground',
                    barClass: 'bg-info',
                  },
                ]}
              />
            </FinanceKpi>
            <FinanceKpi
              label={gastos ? 'Gastos del período' : 'Gastos salud animal'}
              value={totalGastos}
              sub={
                biggest && biggest.value > 0
                  ? `El más alto: ${biggest.name}`
                  : 'Sin gastos en el período'
              }
              icon={gastos ? 'receipt' : 'syringe'}
              status={{ kind: 'alert', count: totalGastos }}
              explainKey={gastos ? 'gastos-total' : 'gastos-salud'}
              plan={plan}
              calculo={calculo}
            >
              <KpiDistribution
                open={openCards}
                label="En qué se fue el gasto"
                empty={<KpiEmpty>Sin gastos en el período</KpiEmpty>}
                max={4}
                items={expenseSlices
                  .filter((sl) => sl.value > 0)
                  .sort((a, b) => b.value - a.value)
                  .map((sl) => ({
                    key: sl.name,
                    label: capitalize(sl.name),
                    count: fmtMoney(sl.value),
                    value: sl.value,
                    ...(EXPENSE_LOOK[sl.name] ?? EXPENSE_LOOK.otros),
                  }))}
              />
            </FinanceKpi>
            <FinanceKpi
              label="Resultado de la operación"
              value={resultado}
              sub={resultSentence(ingresos, totalGastos, resultado)}
              icon="circle-dollar-sign"
              status={{ kind: 'sign', value: resultado }}
              explainKey="utilidad"
              plan={plan}
              calculo={calculo}
            >
              <KpiDistribution
                open={openCards}
                label="Lo que vendiste contra lo que gastaste"
                empty={<KpiEmpty>Sin movimientos en el período</KpiEmpty>}
                items={balanceItems('Vendiste', ingresos, 'Gastaste', totalGastos)}
              />
            </FinanceKpi>
            {caja && (
              <FinanceKpi
                label="Neto de caja"
                value={caja.neto}
                sub="Lo que entró menos lo que salió"
                icon="wallet"
                status={{ kind: 'sign', value: caja.neto }}
                explainKey="caja-neto"
                plan={plan}
                calculo={calculo}
              >
                <KpiDistribution
                  open={openCards}
                  label="Cobrado contra pagado"
                  empty={<KpiEmpty>Sin cobros ni pagos en el período</KpiEmpty>}
                  items={balanceItems('Cobrado', caja.cobros, 'Pagado', caja.pagos)}
                />
              </FinanceKpi>
            )}
            {saldos && (
              <FinanceKpi
                label="Te deben"
                value={saldos.por_cobrar}
                sub={`Y tú debes ${fmtMoney(saldos.por_pagar)}`}
                icon="hourglass"
                status={{ kind: 'info' }}
                explainKey="saldos-cobrar"
                plan={plan}
                calculo={calculo}
              >
                <KpiDistribution
                  open={openCards}
                  label="Lo que te deben contra lo que debes"
                  empty={<KpiEmpty>Sin saldos pendientes</KpiEmpty>}
                  items={balanceItems('Te deben', saldos.por_cobrar, 'Debes', saldos.por_pagar)}
                />
              </FinanceKpi>
            )}
            <FinanceKpi
              label="Patrimonio"
              value={patrimonio}
              sub="Lo que vale hoy lo que tienes"
              icon="landmark"
              status={{ kind: 'info' }}
              explainKey="patrimonio"
              plan={plan}
              calculo={calculo}
            >
              <KpiDistribution
                open={openCards}
                label="De qué está hecho el patrimonio"
                empty={<KpiEmpty>Sin bienes registrados</KpiEmpty>}
                items={[
                  {
                    key: 'inventario',
                    label: 'Inventario',
                    count: fmtMoney(summary.valor_inventario),
                    value: summary.valor_inventario,
                    icon: <Icon name="package" size={15} />,
                    chipClass: 'bg-supply-alimento text-supply-alimento-foreground',
                    barClass: 'bg-supply-alimento-foreground',
                  },
                  ...(showTools
                    ? [
                        {
                          key: 'herramientas',
                          label: 'Equipos',
                          count: fmtMoney(summary.valor_herramientas),
                          value: summary.valor_herramientas,
                          icon: <Icon name="wrench" size={15} />,
                          chipClass: 'bg-supply-combustible text-supply-combustible-foreground',
                          barClass: 'bg-supply-combustible-foreground',
                        },
                      ]
                    : []),
                  {
                    key: 'hato',
                    label: 'Hato',
                    count: fmtMoney(summary.valor_hato),
                    value: summary.valor_hato,
                    icon: <Icon name="beef" size={15} />,
                    chipClass: 'bg-animal-bovino text-animal-bovino-foreground',
                    barClass: 'bg-animal-bovino-foreground',
                  },
                ]}
              />
            </FinanceKpi>
          </>
        )}
      </SummaryCards>

      {trend}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SectionCard
          title="¿En qué se va la plata?"
          subtitle="Los gastos del período, del más alto al más bajo"
          divided={false}
        >
          <BreakdownDonut
            slices={expenseSlices}
            total={totalGastos}
            totalLabel="gastos"
            emptyTitle="Sin gastos en el período"
            emptyDescription="Aquí verás en qué se reparte lo que gastas."
          />
        </SectionCard>
        <SectionCard
          title={productSlices.length > 0 ? 'Ingresos por producto' : '¿De dónde entra la plata?'}
          subtitle={
            productSlices.length > 0
              ? 'Qué es lo que más vendes en el período'
              : 'Las ventas registradas y los animales vendidos'
          }
          divided={false}
        >
          {productSlices.length > 0 && (
            <CalcExplainer items={[explain('ingresos-tipo', plan, calculo)]} className="px-5" />
          )}
          <BreakdownDonut
            slices={productSlices.length > 0 ? productSlices : incomeSlices}
            total={ingresos}
            totalLabel="ingresos"
            emptyTitle="Sin ingresos en el período"
            emptyDescription="Aquí verás de dónde viene lo que vendes."
          />
        </SectionCard>
      </div>

      {/* The figures in detail, each with how it is calculated and the records behind it. */}
      {(caja || saldos) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
          {caja && (
            <SectionCard title="Movimiento de caja" subtitle="Lo que entró y salió en el período">
              <div className="divide-y divide-muted">
                <AmountRow
                  label="Cobros"
                  value={fmtMoney(caja.cobros)}
                  explain={explain('caja-cobros', plan, calculo)}
                  onDetail={open('cobros')}
                />
                <AmountRow
                  label="Pagos"
                  value={fmtMoney(caja.pagos)}
                  explain={explain('caja-pagos', plan, calculo)}
                  onDetail={open('pagos')}
                />
                <AmountRow
                  label="Neto de caja"
                  value={fmtMoney(caja.neto)}
                  strong
                  negative={caja.neto < 0}
                  explain={explain('caja-neto', plan, calculo)}
                />
              </div>
            </SectionCard>
          )}
          {saldos && (
            <SectionCard title="Saldos pendientes" subtitle="Al último día del período">
              <div className="divide-y divide-muted">
                <AmountRow
                  label="Por cobrar"
                  value={fmtMoney(saldos.por_cobrar)}
                  explain={explain('saldos-cobrar', plan, calculo)}
                  onDetail={open('por_cobrar')}
                />
                <AmountRow
                  label="Por pagar"
                  value={fmtMoney(saldos.por_pagar)}
                  negative={saldos.por_pagar > 0}
                  explain={explain('saldos-pagar', plan, calculo)}
                  onDetail={open('por_pagar')}
                />
              </div>
            </SectionCard>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
        {(summary.ingresos_produccion !== undefined || summary.ingresos_animales !== undefined) && (
          <SectionCard title="Ingresos del período" subtitle="De dónde salen los ingresos">
            <div className="divide-y divide-muted">
              <AmountRow
                label="Ventas registradas"
                value={fmtMoney(summary.ingresos_produccion ?? 0)}
                explain={explain('ingresos-produccion', plan, calculo)}
                onDetail={open('ventas')}
              />
              <AmountRow
                label="Ventas de animales"
                value={fmtMoney(summary.ingresos_animales ?? 0)}
                explain={explain('ingresos-animales', plan, calculo)}
              />
              <AmountRow
                label="Total ingresos"
                value={fmtMoney(ingresos)}
                strong
                explain={explain('ingresos', plan, calculo)}
              />
            </div>
          </SectionCard>
        )}

        <SectionCard title="Patrimonio estimado" subtitle="Valor actual de activos registrados">
          <div className="divide-y divide-muted">
            <AmountRow
              label="Valor inventario insumos"
              value={fmtMoney(summary.valor_inventario)}
              explain={explain('inventario', plan, calculo)}
            />
            {showTools && (
              <AmountRow
                label="Valor herramientas"
                value={fmtMoney(summary.valor_herramientas)}
                explain={explain('herramientas', plan, calculo)}
              />
            )}
            <AmountRow
              label="Valor del hato"
              value={fmtMoney(summary.valor_hato)}
              explain={explain('hato', plan, calculo)}
            />
            <AmountRow
              label="Total patrimonio"
              value={fmtMoney(patrimonio)}
              strong
              explain={explain('patrimonio', plan, calculo)}
            />
          </div>
        </SectionCard>
      </div>

      {gastos && (
        <SectionCard title="Gastos detallados" subtitle="Desglose del gasto del período por origen">
          <div className="divide-y divide-muted">
            <AmountRow
              label="Animales"
              value={fmtMoney(gastos.animales ?? 0)}
              explain={explain('gastos-animales', plan, calculo)}
            />
            <AmountRow
              label="Insumos consumidos"
              value={fmtMoney(gastos.insumos)}
              explain={explain('gastos-insumos', plan, calculo)}
            />
            <AmountRow
              label="Salud animal"
              value={fmtMoney(gastos.salud)}
              explain={explain('gastos-salud', plan, calculo)}
              onDetail={open('salud')}
            />
            <AmountRow
              label="Cultivos"
              value={fmtMoney(gastos.cultivos ?? 0)}
              explain={explain('gastos-cultivos', plan, calculo)}
            />
            <AmountRow
              label="Costo de lo vendido"
              value={fmtMoney(gastos.produccion)}
              explain={explain('gastos-produccion', plan, calculo)}
              onDetail={open('costo_ventas')}
            />
            {gastos.personal !== undefined && (
              <AmountRow
                label="Personal"
                value={fmtMoney(gastos.personal)}
                explain={explain('gastos-personal', plan, calculo)}
                onDetail={open('personal')}
              />
            )}
            {gastos.otros !== undefined && (
              <AmountRow
                label="Otros gastos"
                value={fmtMoney(gastos.otros)}
                explain={explain('gastos-otros', plan, calculo)}
                onDetail={open('otros_gastos')}
              />
            )}
            {/* Herramientas is not part of Semilla: the line only exists from Profesional. */}
            {showTools && gastos.herramientas !== undefined && (
              <AmountRow
                label="Mantenimiento de herramientas"
                value={fmtMoney(gastos.herramientas)}
                explain={explain('gastos-herramientas', plan, calculo)}
              />
            )}
            {isEnterprise ? (
              <div className="bg-muted">
                <AmountRow label="Total gastos" value={fmtMoney(gastos.total)} strong />
                <RowHint>
                  {`Suma las categorías de arriba más las pérdidas del período (${fmtMoney(perdidas)}), que se detallan más abajo. Las pérdidas ya están incluidas en este total: no se suman otra vez.`}
                </RowHint>
                <CalcExplainer
                  items={[explain('gastos-total', plan, calculo)]}
                  className="px-5 pb-3 -mt-2"
                />
              </div>
            ) : (
              <AmountRow
                label="Total gastos"
                value={fmtMoney(gastos.total)}
                strong
                explain={explain('gastos-total', plan, calculo)}
              />
            )}
          </div>
        </SectionCard>
      )}

      {isEnterprise && (
        <SectionCard
          title="Estructura de costos y pérdidas"
          subtitle="Pérdidas registradas del período"
        >
          {/* The backend has no source for fixed and variable costs yet and
              always sends 0 for both, so they are flagged instead of shown as a
              real $0. Show the amounts once the backend computes them. */}
          <CardNote>
            Los costos fijos y variables están en desarrollo: todavía no se calculan ni se suman en
            los gastos del período.
          </CardNote>
          <div className="divide-y divide-muted">
            <NotComputedRow
              label="Costos fijos"
              explain={explain('costos-desarrollo', plan, calculo)}
            />
            <NotComputedRow label="Costos variables" />
            <div>
              <AmountRow
                label="Pérdidas"
                value={fmtMoney(perdidas)}
                negative={perdidas > 0}
                explain={explain('perdidas', plan, calculo)}
              />
              <RowHint>
                Ya están incluidas en el total de gastos de arriba: no se suman otra vez.
              </RowHint>
            </div>
          </div>
        </SectionCard>
      )}
      {detail && (
        <FigureDetailModal
          figure={detail}
          start={summary.period_start}
          end={summary.period_end}
          onClose={() => setDetail(null)}
          onOpen={(target) => {
            setDetail(null)
            onOpenRecord?.(target, detail)
          }}
        />
      )}
    </div>
  )
}
