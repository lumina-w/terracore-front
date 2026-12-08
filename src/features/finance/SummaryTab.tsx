import type React from 'react'
import { useEffect, useState } from 'react'
import { DonutPlaceholder } from '@/components/molecules/chart-placeholders'
import { DonutChart, type DonutChartSlice } from '@/components/molecules/donut-chart'
import { EmptyState } from '@/components/molecules/empty-state'
import {
  KpiCard,
  KpiDistribution,
  KpiEmpty,
  type KpiDistributionItem,
} from '@/components/molecules/kpi-card'
import { SectionCard } from '@/components/molecules/section-card'
import { ListPanelTitle } from '@/components/shared/ListPanel'
import { SummaryCards } from '@/components/molecules/summary-cards'
import { Icon } from '@/components/ui/icon'
import { capitalize } from '@/lib/chartColors'
import { cn } from '@/lib/utils'
import { TableSkeleton } from '@/components/ui/skeleton'
import { useFinanceSummary } from '@/hooks/useFinance'
import { CalcExplainer } from '@/features/finance/CalcExplainer'
import { explain } from '@/features/finance/calculationGuide'
import { FigureDetailModal, type OpenTarget } from '@/features/finance/FigureDetailModal'
import { fmtMoney, productLabel, todayISO, fmtMoneyCompact } from '@/features/finance/format'
import type { DetailFigure } from '@/features/finance/moneyTypes'
import {
  PERIODS,
  inPeriodPhrase,
  periodRange,
  periodTitleSuffix,
  type PeriodKey,
} from '@/features/finance/summaryPeriod'
import { FinancePeriodBar } from '@/features/finance/FinancePeriodBar'
import { useFinancePeriod } from '@/features/finance/useFinancePeriod'
import { hasLevel } from '@/features/finance/tabs'
import { AmountRow, CardNote, StateMessage } from '@/features/finance/ui'
import type { FinanceSummary } from '@/features/finance/types'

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

/** Colours an amount by its sign: green above 0, red below. */
function signTone(value: number): { positive?: boolean; negative?: boolean } {
  return { positive: value > 0, negative: value < 0 }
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
  },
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
  initialFocus = null,
  trend,
}: {
  summary: FinanceSummary
  onOpenRecord?: (target: OpenTarget, from: DetailFigure) => void
  /** The figure to reopen when the user comes back from one of its records. */
  initialDetail?: DetailFigure | null
  /** Focuses the general summary filter on a specific comparison (e.g. 'variacion'). */
  initialFocus?: string | null
  /** The month-by-month chart (`FinanceTrendCard`). */
  trend?: React.ReactNode
}) {
  const today = todayISO()
  const prevMonthStart = periodRange('last_month', today, { from: '', to: '' })?.start ?? today
  const periodFilter = useFinancePeriod('month')
  const period: PeriodKey = periodFilter.period === 'all' ? 'month' : periodFilter.period
  const { custom, setCustom, setPeriod } = periodFilter
  useEffect(() => {
    if (initialFocus !== 'variacion') return
    setPeriod('custom')
    setCustom({ from: prevMonthStart, to: today })
  }, [initialFocus, prevMonthStart, setCustom, setPeriod, today])
  const range = periodRange(period, today, custom)

  return (
    <div className="space-y-6">
      <div data-tour="finance-summary-period">
        <FinancePeriodBar
          ariaLabel="Período del resumen"
          period={period}
          onPeriodChange={(value) => setPeriod(value as PeriodKey)}
          custom={custom}
          onCustomChange={setCustom}
          today={today}
          options={PERIODS}
        />
      </div>
      {period === 'month' ? (
        <SummaryBody
          summary={summary}
          period={period}
          custom={custom}
          onOpenRecord={onOpenRecord}
          initialDetail={initialDetail}
          trend={trend}
        />
      ) : range ? (
        <RangedSummary
          range={range}
          period={period}
          custom={custom}
          onOpenRecord={onOpenRecord}
          trend={trend}
        />
      ) : (
        <StateMessage>Elige las dos fechas del período.</StateMessage>
      )}
    </div>
  )
}

function RangedSummary({
  range,
  period,
  custom,
  onOpenRecord,
  trend,
}: {
  range: { start: string; end: string }
  period: PeriodKey
  custom: { from: string; to: string }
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
  return (
    <SummaryBody
      summary={summary}
      period={period}
      custom={custom}
      onOpenRecord={onOpenRecord}
      trend={trend}
    />
  )
}

function ResultBreakdown({
  summary,
  ingresos,
  gastos,
  totalGastos,
  resultado,
  showTools,
  showLosses,
  plan,
  calculo,
  open,
}: {
  summary: FinanceSummary
  ingresos: number
  gastos: FinanceSummary['gastos'] | null
  totalGastos: number
  resultado: number
  showTools: boolean
  showLosses: boolean
  plan: FinanceSummary['plan_level']
  calculo: FinanceSummary['calculo']
  open: (figure: DetailFigure) => () => void
}) {
  return (
    <SectionCard
      title="Desglose del resultado"
      subtitle="Ventas y gastos que forman el resultado del período"
    >
      <div className="flex flex-col">
        <div className="divide-y divide-muted">
          <p className="px-5 py-3 text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
            Ventas
          </p>
          <div>
            <AmountRow
              label="Lotes pecuarios vendidos"
              value={fmtMoney(summary.ingresos_lotes_pecuarios ?? 0)}
              onDetail={open('lotes_pecuarios_vendidos')}
            />
            <AmountRow
              label="Lotes agrícolas vendidos"
              value={fmtMoney(summary.ingresos_lotes_agricolas ?? 0)}
              onDetail={open('lotes_agricolas_vendidos')}
            />
            <AmountRow
              label="Total lotes de producción vendidos"
              value={fmtMoney(summary.ingresos_produccion ?? 0)}
              onDetail={open('lotes_vendidos')}
            />
            <AmountRow
              label="Animales vendidos"
              value={fmtMoney(summary.ingresos_animales ?? 0)}
              onDetail={open('animales_vendidos')}
            />
            <AmountRow
              label="Insumos vendidos"
              value={fmtMoney(summary.ingresos_insumos ?? 0)}
              onDetail={open('insumos_vendidos')}
            />
            {showTools && (
              <AmountRow
                label="Herramientas vendidas"
                value={fmtMoney(summary.ingresos_herramientas ?? 0)}
                onDetail={open('herramientas_vendidas')}
              />
            )}
            <AmountRow label="Total ventas" value={fmtMoney(ingresos)} strong />
          </div>
        </div>
        <div className="divide-y divide-muted border-t border-muted">
          <p className="px-5 py-3 text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
            Costos y gastos
          </p>
          <div>
            {gastos ? (
              <>
                <p className="px-5 py-2 text-2xs font-medium text-muted-foreground">
                  Costos calculados
                </p>
                <AmountRow
                  label="Animales"
                  value={fmtMoney(gastos.animales ?? 0)}
                  onDetail={open('compra_animales')}
                />
                <AmountRow
                  label="Insumos consumidos"
                  value={fmtMoney(gastos.insumos)}
                  onDetail={open('insumos')}
                />
                <AmountRow
                  label="Salud animal"
                  value={fmtMoney(gastos.salud)}
                  onDetail={open('salud')}
                />
                <AmountRow
                  label="Cultivos"
                  value={fmtMoney(gastos.cultivos ?? 0)}
                  onDetail={open('cultivos')}
                />
                <AmountRow
                  label="Costo de lo vendido"
                  value={fmtMoney(gastos.produccion)}
                  onDetail={open('costo_ventas')}
                />
                {showTools && gastos.herramientas !== undefined && (
                  <AmountRow
                    label="Mantenimiento de herramientas"
                    value={fmtMoney(gastos.herramientas)}
                    onDetail={open('herramientas')}
                  />
                )}
                {showLosses && (
                  <AmountRow
                    label="Pérdidas registradas"
                    value={fmtMoney(summary.perdidas ?? 0)}
                    onDetail={open('perdidas')}
                  />
                )}
                <p className="px-5 py-2 text-2xs font-medium text-muted-foreground">
                  Gastos registrados
                </p>
                {gastos.personal !== undefined && (
                  <AmountRow
                    label="Personal"
                    value={fmtMoney(gastos.personal)}
                    onDetail={open('personal')}
                  />
                )}
                {gastos.otros !== undefined && (
                  <AmountRow
                    label="Otros gastos"
                    value={fmtMoney(gastos.otros)}
                    onDetail={open('otros_gastos')}
                  />
                )}
              </>
            ) : (
              <AmountRow label="Gastos de salud animal" value={fmtMoney(totalGastos)} />
            )}
            <AmountRow label="Total gastos" value={fmtMoney(totalGastos)} strong />
          </div>
        </div>
        <div className="border-t border-muted">
          <AmountRow
            label="Resultado del período"
            value={fmtMoney(resultado)}
            strong
            negative={resultado < 0}
          />
          {(summary.horas_trabajadas ?? 0) > 0 && (
            <AmountRow
              label="Horas registradas (informativo)"
              value={`${Number(summary.horas_trabajadas ?? 0).toLocaleString('es-CO')} h`}
            />
          )}
        </div>
      </div>
      {showLosses && (
        <RowHint>
          Las pérdidas ya están incluidas en el total de gastos: no se suman otra vez.
        </RowHint>
      )}
      <CalcExplainer
        items={[
          explain('ingresos', plan, calculo),
          explain(gastos ? 'gastos-total' : 'gastos-salud', plan, calculo),
          explain('utilidad', plan, calculo),
          ...((summary.horas_trabajadas ?? 0) ? [explain('horas-trabajadas', plan, calculo)] : []),
        ]}
        className="px-5 pb-3"
      />
    </SectionCard>
  )
}

function SummaryBody({
  summary,
  period = 'month',
  custom,
  onOpenRecord,
  initialDetail = null,
  trend,
}: {
  summary: FinanceSummary
  period?: PeriodKey
  custom?: { from: string; to: string }
  /** `from` is the figure the record was opened from, to come back to it. */
  onOpenRecord?: (target: OpenTarget, from: DetailFigure) => void
  initialDetail?: DetailFigure | null
  trend?: React.ReactNode
}) {
  const suffix = periodTitleSuffix(period, custom)
  const inPeriod = inPeriodPhrase(period, custom)
  const [detail, setDetail] = useState<DetailFigure | null>(initialDetail)
  const open = (figure: DetailFigure) => () => setDetail(figure)
  const caja = summary.caja ?? null
  const saldos = summary.saldos ?? null
  const hasCashMovement = Boolean(caja && (caja.cobros > 0 || caja.pagos > 0))
  const hasPendingBalances = Boolean(saldos && (saldos.por_cobrar > 0 || saldos.por_pagar > 0))
  const plan = summary.plan_level
  const calculo = summary.calculo
  const gastos = summary.gastos ?? null
  const isEnterprise = summary.plan_level === 'enterprise'
  const showLosses = hasLevel(summary.plan_level, 'profesional')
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
        {
          name: 'animales',
          value: gastos.animales ?? 0,
          onSelect: open('compra_animales'),
          selectLabel: 'Ver compra de animales',
        },
        {
          name: 'insumos',
          value: gastos.insumos,
          onSelect: open('insumos'),
          selectLabel: 'Ver insumos consumidos',
        },
        {
          name: 'salud',
          value: gastos.salud,
          onSelect: open('salud'),
          selectLabel: 'Ver gastos de salud',
        },
        {
          name: 'cultivos',
          value: gastos.cultivos ?? 0,
          onSelect: open('cultivos'),
          selectLabel: 'Ver gastos de cultivos',
        },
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
        ...(showTools
          ? [
              {
                name: 'herramientas',
                value: gastos.herramientas ?? 0,
                onSelect: open('herramientas'),
                selectLabel: 'Ver mantenimiento de herramientas',
              },
            ]
          : []),
        // From Profesional the losses are part of the total.
        ...(showLosses
          ? [
              {
                name: 'por pérdidas',
                value: perdidas,
                onSelect: open('perdidas'),
                selectLabel: 'Ver pérdidas',
              },
            ]
          : []),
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
  // The parts of today's equity, for its rows and its donut.
  const equitySlices: (DonutChartSlice & { label: string })[] = [
    { name: 'inventario', label: 'Inventario', value: summary.valor_inventario },
    ...(showTools
      ? [{ name: 'equipos', label: 'Equipos', value: summary.valor_herramientas }]
      : []),
    { name: 'hato', label: 'Hato', value: summary.valor_hato },
    {
      name: 'producción en stock',
      label: 'Producción en stock',
      value: summary.valor_produccion ?? 0,
    },
  ]
  const shownExpenseSlices = expenseSlices
    .filter((slice) => slice.value > 0)
    .sort((a, b) => b.value - a.value)
  const shownIncomeSlices = (productSlices.length > 0 ? productSlices : incomeSlices)
    .filter((slice) => slice.value > 0)
    .sort((a, b) => b.value - a.value)

  return (
    <div className="space-y-6">
      {/* At a glance: the three figures of the period and, under them, where each
          comes from. "Ver resumen" unfolds the chips of every card. */}
      <SummaryCards columns={3}>
        {(openCards) => (
          <>
            <KpiCard
              label={`Ingresos ${suffix}`}
              value={fmtMoney(ingresos)}
              sub="Lo vendido, cobrado o no"
              icon={<Icon name="dollar-sign" size={20} />}
              status={{ kind: 'good', count: ingresos }}
            >
              <KpiDistribution
                open={openCards}
                label="De dónde salen los ingresos"
                empty={<KpiEmpty>Ninguna venta registrada {inPeriod}</KpiEmpty>}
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
              <CalcExplainer items={[explain('ingresos', plan, calculo)]} />
            </KpiCard>
            <KpiCard
              label={gastos ? `Gastos ${suffix}` : `Gastos salud animal ${suffix}`}
              value={fmtMoney(totalGastos)}
              sub={
                biggest && biggest.value > 0
                  ? `El más alto: ${biggest.name}`
                  : `Sin gastos ${inPeriod}`
              }
              icon={<Icon name="dollar-sign" size={20} />}
              status={{ kind: 'alert', count: totalGastos }}
            >
              <KpiDistribution
                open={openCards}
                label="En qué se fue el gasto"
                empty={<KpiEmpty>Ningún gasto registrado {inPeriod}</KpiEmpty>}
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
              <CalcExplainer
                items={[explain(gastos ? 'gastos-total' : 'gastos-salud', plan, calculo)]}
              />
            </KpiCard>
            <KpiCard
              label={`Resultado ${suffix}`}
              value={fmtMoney(resultado)}
              sub={resultSentence(ingresos, totalGastos, resultado)}
              icon={<Icon name="dollar-sign" size={20} />}
              status={{ kind: 'sign', value: resultado }}
            >
              <KpiDistribution
                open={openCards}
                label="Lo que vendiste contra lo que gastaste"
                empty={<KpiEmpty>Ningún movimiento financiero registrado {inPeriod}</KpiEmpty>}
                items={balanceItems('Vendiste', ingresos, 'Gastaste', totalGastos)}
              />
              <CalcExplainer items={[explain('utilidad', plan, calculo)]} />
            </KpiCard>
          </>
        )}
      </SummaryCards>

      <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 lg:grid-cols-3">
        {trend && <div data-tour="finance-trend">{trend}</div>}
        <SectionCard
          title={`Gastos ${suffix}`}
          subtitle={`¿En qué se va la plata? Del más alto al más bajo`}
        >
          {shownExpenseSlices.length === 0 ? (
            <EmptyState
              icon="dollar-sign"
              title={`Sin gastos ${inPeriod}`}
              description="Aquí verás en qué se reparte lo que gastas."
              illustration={<DonutPlaceholder />}
              className="flex-1 justify-center"
            />
          ) : (
            <DonutChart
              size="large"
              slices={shownExpenseSlices}
              total={fmtMoneyCompact(totalGastos)}
              totalLabel="gastos"
              formatValue={fmtMoneyCompact}
              formatCenter={fmtMoneyCompact}
            />
          )}
        </SectionCard>
        <SectionCard
          title={
            productSlices.length > 0 ? `Ingresos por producto ${suffix}` : `Ingresos ${suffix}`
          }
          subtitle={
            productSlices.length > 0
              ? `Qué es lo que más vendes ${inPeriod}`
              : `Las ventas registradas y los animales vendidos ${inPeriod}`
          }
        >
          {productSlices.length > 0 && (
            <CalcExplainer items={[explain('ingresos-tipo', plan, calculo)]} className="px-5" />
          )}
          {shownIncomeSlices.length === 0 ? (
            <EmptyState
              icon="dollar-sign"
              title={`Sin ingresos ${inPeriod}`}
              description="Aquí verás de dónde viene lo que vendes."
              illustration={<DonutPlaceholder />}
              className="flex-1 justify-center"
            />
          ) : (
            <DonutChart
              size="large"
              slices={shownIncomeSlices}
              total={fmtMoneyCompact(ingresos)}
              totalLabel="ingresos"
              formatValue={fmtMoneyCompact}
              formatCenter={fmtMoneyCompact}
            />
          )}
        </SectionCard>
      </div>

      <div
        className={cn(
          'grid grid-cols-1 items-start gap-4',
          (hasCashMovement || hasPendingBalances) && 'md:grid-cols-2',
          hasCashMovement && hasPendingBalances && 'lg:grid-cols-3',
        )}
      >
        <ResultBreakdown
          summary={summary}
          ingresos={ingresos}
          gastos={gastos}
          totalGastos={totalGastos}
          resultado={resultado}
          showTools={showTools}
          showLosses={showLosses}
          plan={plan}
          calculo={calculo}
          open={open}
        />

        {hasCashMovement && caja && (
          <SectionCard
            title={`Dinero que ya se movió ${suffix}`}
            subtitle={`Cobros y pagos que ocurrieron ${inPeriod}`}
          >
            <CardNote>
              No cambia el resultado del período: una venta cuenta desde que la registras, aunque
              todavía no la hayas cobrado.
            </CardNote>
            <div className="divide-y divide-muted">
              <AmountRow label="Cobrado" value={fmtMoney(caja.cobros)} onDetail={open('cobros')} />
              <AmountRow label="Pagado" value={fmtMoney(caja.pagos)} onDetail={open('pagos')} />
              <AmountRow
                label="Neto de caja"
                value={fmtMoney(caja.neto)}
                strong
                negative={caja.neto < 0}
              />
              <CalcExplainer
                items={[
                  explain('caja-cobros', plan, calculo),
                  explain('caja-pagos', plan, calculo),
                  explain('caja-neto', plan, calculo),
                ]}
                className="px-5 pb-3"
              />
            </div>
          </SectionCard>
        )}
        {hasPendingBalances && saldos && (
          <SectionCard title="Pagos pendientes" subtitle="Al último día del período">
            <div className="divide-y divide-muted">
              <AmountRow
                label="Te deben"
                value={fmtMoney(saldos.por_cobrar)}
                onDetail={open('por_cobrar')}
              />
              <AmountRow
                label="Debes"
                value={fmtMoney(saldos.por_pagar)}
                negative={saldos.por_pagar > 0}
                onDetail={open('por_pagar')}
              />
              <CalcExplainer
                items={[
                  explain('saldos-cobrar', plan, calculo),
                  explain('saldos-pagar', plan, calculo),
                ]}
                className="px-5 pb-3"
              />
            </div>
          </SectionCard>
        )}
      </div>

      <div className="border-t border-border pt-6 space-y-5">
        <ListPanelTitle
          title="Valor actual de tu finca"
          subtitle="Este cálculo no se ve afectado por los filtros de tiempo."
        />
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
          <SectionCard
            tone="accent"
            title="Patrimonio al día de hoy"
            subtitle="Lo que tienes hoy, sin importar el período seleccionado"
          >
            <div className="divide-y divide-accent-100">
              {equitySlices.map((part) => (
                <AmountRow
                  key={part.name}
                  label={part.label}
                  value={fmtMoney(part.value)}
                  {...signTone(part.value)}
                />
              ))}
              {(summary.entradas_inventario ?? 0) > 0 && (
                <AmountRow
                  label="Entradas de inventario (período, informativo)"
                  value={fmtMoney(summary.entradas_inventario ?? 0)}
                />
              )}
              <AmountRow
                label="Total estimado"
                value={fmtMoney(patrimonio)}
                strong
                {...signTone(patrimonio)}
              />
            </div>
            <CalcExplainer
              items={[
                explain('inventario', plan, calculo),
                ...(showTools ? [explain('herramientas', plan, calculo)] : []),
                explain('hato', plan, calculo),
                explain('produccion-stock', plan, calculo),
                explain('patrimonio', plan, calculo),
                ...((summary.entradas_inventario ?? 0) > 0
                  ? [explain('entradas-inventario', plan, calculo)]
                  : []),
              ]}
              className="px-5 pb-3"
            />
          </SectionCard>
          <SectionCard
            title="En qué está el valor de tu finca"
            subtitle="Cómo se reparte el patrimonio de hoy"
          >
            <DonutChart
              size="large"
              slices={equitySlices
                .filter((part) => part.value > 0)
                .sort((a, b) => b.value - a.value)}
              total={fmtMoneyCompact(patrimonio)}
              totalLabel="patrimonio"
              formatValue={fmtMoneyCompact}
              formatCenter={fmtMoneyCompact}
              emptyIcon="dollar-sign"
              emptyTitle="Sin patrimonio registrado"
              emptyDescription="Aquí verás cómo se reparte el valor de tu inventario, hato y producción."
            />
          </SectionCard>
        </div>
      </div>

      {isEnterprise && (
        <SectionCard
          title="Estructura de costos y pérdidas"
          subtitle="Cómo se reparten los gastos del período y las pérdidas registradas"
        >
          <div className="divide-y divide-muted">
            <div>
              <AmountRow
                label="Costos fijos"
                value={fmtMoney(summary.costos_fijos ?? 0)}
                explain={explain('costos-fijos', plan, calculo)}
              />
              <RowHint>Salarios, gastos generales y mantenimiento de herramientas.</RowHint>
            </div>
            <div>
              <AmountRow
                label="Costos variables"
                value={fmtMoney(summary.costos_variables ?? 0)}
                explain={explain('costos-variables', plan, calculo)}
              />
              <RowHint>
                Fijos y variables reparten el total de gastos de arriba: no se suman otra vez.
              </RowHint>
            </div>
            <div>
              <AmountRow
                label="Pérdidas"
                value={fmtMoney(perdidas)}
                negative={perdidas > 0}
                explain={explain('perdidas', plan, calculo)}
                onDetail={open('perdidas')}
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
