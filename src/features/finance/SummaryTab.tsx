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
import { SectionCard } from '@/components/molecules/section-card'
import { SummaryCards } from '@/components/molecules/summary-cards'
import { CustomSelect, DatePickerInput } from '@/components/shared/form-fields'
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
import type { FinanceSummary } from './types'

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
          <div className="w-full sm:max-w-56">
            <CustomSelect
              ariaLabel="Período del resumen"
              value={period}
              onChange={(value) => setPeriod(value as PeriodKey)}
              options={PERIODS.map((item) => ({ value: item.id, label: item.label }))}
              searchable
              searchPlaceholder="Buscar período…"
            />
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
  const hasCashMovement = Boolean(caja && (caja.cobros > 0 || caja.pagos > 0))
  const hasPendingBalances = Boolean(saldos && (saldos.por_cobrar > 0 || saldos.por_pagar > 0))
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
              label="Ingresos del período"
              value={fmtMoney(ingresos)}
              sub="Lo vendido, cobrado o no"
              icon={<Icon name="trending-up" size={20} />}
              status={{ kind: 'good', count: ingresos }}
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
              <CalcExplainer items={[explain('ingresos', plan, calculo)]} />
            </KpiCard>
            <KpiCard
              label={gastos ? 'Gastos del período' : 'Gastos salud animal'}
              value={fmtMoney(totalGastos)}
              sub={
                biggest && biggest.value > 0
                  ? `El más alto: ${biggest.name}`
                  : 'Sin gastos en el período'
              }
              icon={<Icon name={gastos ? 'receipt' : 'syringe'} size={20} />}
              status={{ kind: 'alert', count: totalGastos }}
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
              <CalcExplainer
                items={[explain(gastos ? 'gastos-total' : 'gastos-salud', plan, calculo)]}
              />
            </KpiCard>
            <KpiCard
              label="Resultado de la operación"
              value={fmtMoney(resultado)}
              sub={resultSentence(ingresos, totalGastos, resultado)}
              icon={<Icon name="circle-dollar-sign" size={20} />}
              status={{ kind: 'sign', value: resultado }}
            >
              <KpiDistribution
                open={openCards}
                label="Lo que vendiste contra lo que gastaste"
                empty={<KpiEmpty>Sin movimientos en el período</KpiEmpty>}
                items={balanceItems('Vendiste', ingresos, 'Gastaste', totalGastos)}
              />
              <CalcExplainer items={[explain('utilidad', plan, calculo)]} />
            </KpiCard>
          </>
        )}
      </SummaryCards>

      {trend}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SectionCard
          title="¿En qué se va la plata?"
          subtitle="Los gastos del período, del más alto al más bajo"
        >
          {shownExpenseSlices.length === 0 ? (
            <EmptyState
              icon="chart-pie"
              title="Sin gastos en el período"
              description="Aquí verás en qué se reparte lo que gastas."
              illustration={<DonutPlaceholder />}
              className="flex-1 justify-center"
            />
          ) : (
            <DonutChart
              slices={shownExpenseSlices}
              total={fmtMoneyShort(totalGastos)}
              totalLabel="gastos"
              formatValue={fmtMoney}
              formatCenter={fmtMoneyShort}
            />
          )}
        </SectionCard>
        <SectionCard
          title={productSlices.length > 0 ? 'Ingresos por producto' : '¿De dónde entra la plata?'}
          subtitle={
            productSlices.length > 0
              ? 'Qué es lo que más vendes en el período'
              : 'Las ventas registradas y los animales vendidos'
          }
        >
          {productSlices.length > 0 && (
            <CalcExplainer items={[explain('ingresos-tipo', plan, calculo)]} className="px-5" />
          )}
          {shownIncomeSlices.length === 0 ? (
            <EmptyState
              icon="chart-pie"
              title="Sin ingresos en el período"
              description="Aquí verás de dónde viene lo que vendes."
              illustration={<DonutPlaceholder />}
              className="flex-1 justify-center"
            />
          ) : (
            <DonutChart
              slices={shownIncomeSlices}
              total={fmtMoneyShort(ingresos)}
              totalLabel="ingresos"
              formatValue={fmtMoney}
              formatCenter={fmtMoneyShort}
            />
          )}
        </SectionCard>
      </div>

      {(hasCashMovement || hasPendingBalances) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
          {hasCashMovement && caja && (
            <SectionCard
              title="Dinero que ya se movió"
              subtitle="Cobros y pagos que ya ocurrieron en el período"
            >
              <CardNote>
                No cambia el resultado del período: una venta cuenta desde que la registras, aunque
                todavía no la hayas cobrado.
              </CardNote>
              <div className="divide-y divide-muted">
                <AmountRow
                  label="Cobrado"
                  value={fmtMoney(caja.cobros)}
                  onDetail={open('cobros')}
                />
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
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
        <SectionCard
          title="Desglose del resultado"
          subtitle="Ventas y gastos que forman el resultado del período"
        >
          <div className="divide-y divide-muted">
            {(summary.ingresos_produccion !== undefined ||
              summary.ingresos_animales !== undefined) && (
              <>
                <AmountRow
                  label="Ventas registradas"
                  value={fmtMoney(summary.ingresos_produccion ?? 0)}
                  onDetail={open('ventas')}
                />
                <AmountRow
                  label="Ventas de animales"
                  value={fmtMoney(summary.ingresos_animales ?? 0)}
                />
              </>
            )}
            <AmountRow label="Total ventas" value={fmtMoney(ingresos)} strong />
            {gastos ? (
              <>
                <AmountRow label="Animales" value={fmtMoney(gastos.animales ?? 0)} />
                <AmountRow label="Insumos consumidos" value={fmtMoney(gastos.insumos)} />
                <AmountRow
                  label="Salud animal"
                  value={fmtMoney(gastos.salud)}
                  onDetail={open('salud')}
                />
                <AmountRow label="Cultivos" value={fmtMoney(gastos.cultivos ?? 0)} />
                <AmountRow
                  label="Costo de lo vendido"
                  value={fmtMoney(gastos.produccion)}
                  onDetail={open('costo_ventas')}
                />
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
                {showTools && gastos.herramientas !== undefined && (
                  <AmountRow
                    label="Mantenimiento de herramientas"
                    value={fmtMoney(gastos.herramientas)}
                  />
                )}
              </>
            ) : (
              <AmountRow label="Gastos de salud animal" value={fmtMoney(totalGastos)} />
            )}
            <AmountRow label="Total gastos" value={fmtMoney(totalGastos)} strong />
            <AmountRow
              label="Resultado del período"
              value={fmtMoney(resultado)}
              strong
              negative={resultado < 0}
            />
          </div>
          {isEnterprise && (
            <RowHint>
              Las pérdidas ya están incluidas en el total de gastos: no se suman otra vez.
            </RowHint>
          )}
          <CalcExplainer
            items={[
              explain('ingresos', plan, calculo),
              explain(gastos ? 'gastos-total' : 'gastos-salud', plan, calculo),
              explain('utilidad', plan, calculo),
            ]}
            className="px-5 pb-3"
          />
        </SectionCard>

        <SectionCard
          title="Valor actual de tu finca"
          subtitle="Lo que tienes hoy, no depende del período seleccionado"
        >
          <div className="divide-y divide-muted">
            <AmountRow label="Inventario" value={fmtMoney(summary.valor_inventario)} />
            {showTools && (
              <AmountRow label="Equipos" value={fmtMoney(summary.valor_herramientas)} />
            )}
            <AmountRow label="Hato" value={fmtMoney(summary.valor_hato)} />
            <AmountRow label="Total estimado" value={fmtMoney(patrimonio)} strong />
          </div>
          <CalcExplainer
            items={[
              explain('inventario', plan, calculo),
              ...(showTools ? [explain('herramientas', plan, calculo)] : []),
              explain('hato', plan, calculo),
              explain('patrimonio', plan, calculo),
            ]}
            className="px-5 pb-3"
          />
        </SectionCard>
      </div>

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
