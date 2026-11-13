import type React from 'react'
import { useState } from 'react'
import { KpiCard } from '@/components/molecules/kpi-card'
import { SectionCard } from '@/components/molecules/section-card'
import { Segment, Segmented } from '@/components/molecules/segmented'
import { DatePickerInput } from '@/components/shared/form-fields'
import { Icon } from '@/components/ui/icon'
import { TableSkeleton } from '@/components/ui/skeleton'
import { useFinanceSummary } from '@/hooks/useFinance'
import { CalcExplainer } from './CalcExplainer'
import { explain } from './calculationGuide'
import { FigureDetailModal, type OpenTarget } from './FigureDetailModal'
import { fmtMoney, productLabel, todayISO } from './format'
import type { DetailFigure } from './moneyTypes'
import { PERIODS, periodRange, type PeriodKey } from './summaryPeriod'
import { hasLevel } from './tabs'
import { AmountRow, CardNote, NotComputedRow, StateMessage } from './ui'
import type { FinancePlanLevel, FinanceSummary } from './types'

function FinanceKpi({
  calculo,
  label,
  value,
  icon,
  tone,
  explainKey,
  plan,
}: {
  label: string
  value: number
  icon: string
  tone: 'income' | 'expense' | 'profit'
  explainKey: string
  plan: FinancePlanLevel
  calculo?: FinanceSummary['calculo']
}) {
  const kpiTone =
    tone === 'income'
      ? 'success'
      : tone === 'expense'
        ? 'danger'
        : value >= 0
          ? 'success'
          : 'danger'
  return (
    <KpiCard
      label={label}
      value={fmtMoney(value)}
      icon={<Icon name={icon} size={20} />}
      tone={kpiTone}
      footer={<CalcExplainer items={[explain(explainKey, plan, calculo)]} className="-mt-2" />}
    />
  )
}

/** Secondary text under an amount row, for what the amount does or does not include. */
function RowHint({ children }: { children: React.ReactNode }) {
  return <p className="px-5 pb-3 -mt-1 text-xs text-muted-foreground">{children}</p>
}

/**
 * Resumen: the result of the operation, the cash movement and the balances
 * still owed, for the facility in the header and the period chosen here. Every
 * total that has records behind it opens them, and each record opens its source.
 */
export function SummaryTab({
  summary,
  onOpenRecord,
}: {
  summary: FinanceSummary
  onOpenRecord?: (target: OpenTarget) => void
}) {
  const [period, setPeriod] = useState<PeriodKey>('month')
  const [custom, setCustom] = useState({ from: '', to: '' })
  const today = todayISO()
  const range = periodRange(period, today, custom)

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-3 flex-wrap">
          <Segmented
            value={period}
            onValueChange={(v) => setPeriod(v as PeriodKey)}
            ariaLabel="Período del resumen"
            className="max-md:w-full md:w-fit"
          >
            {PERIODS.map((p) => (
              <Segment key={p.id} value={p.id}>
                {p.label}
              </Segment>
            ))}
          </Segmented>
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
        <SummaryBody summary={summary} onOpenRecord={onOpenRecord} />
      ) : range ? (
        <RangedSummary range={range} onOpenRecord={onOpenRecord} />
      ) : (
        <StateMessage>Elige las dos fechas del período.</StateMessage>
      )}
    </div>
  )
}

function RangedSummary({
  range,
  onOpenRecord,
}: {
  range: { start: string; end: string }
  onOpenRecord?: (target: OpenTarget) => void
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
  return <SummaryBody summary={summary} onOpenRecord={onOpenRecord} />
}

function SummaryBody({
  summary,
  onOpenRecord,
}: {
  summary: FinanceSummary
  onOpenRecord?: (target: OpenTarget) => void
}) {
  const [detail, setDetail] = useState<DetailFigure | null>(null)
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
  const ingresosDetalle = Object.entries(summary.ingresos_detalle ?? {}).sort(
    ([, a], [, b]) => b - a,
  )

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 items-start md:grid-cols-3 gap-4">
        <FinanceKpi
          label="Ingresos del período"
          value={summary.ingresos_mes}
          icon="trending-up"
          tone="income"
          explainKey="ingresos"
          plan={plan}
          calculo={calculo}
        />
        <FinanceKpi
          label={gastos ? 'Gastos del período' : 'Gastos salud animal'}
          value={gastos ? gastos.total : summary.gastos_salud_mes}
          icon={gastos ? 'receipt' : 'syringe'}
          tone="expense"
          explainKey={gastos ? 'gastos-total' : 'gastos-salud'}
          plan={plan}
          calculo={calculo}
        />
        <FinanceKpi
          label="Resultado de la operación"
          value={summary.utilidad_estimada}
          icon="circle-dollar-sign"
          tone="profit"
          explainKey="utilidad"
          plan={plan}
          calculo={calculo}
        />
      </div>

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
              value={fmtMoney(summary.ingresos_mes)}
              strong
              explain={explain('ingresos', plan, calculo)}
            />
          </div>
        </SectionCard>
      )}

      {ingresosDetalle.length > 0 && (
        <SectionCard title="Ingresos por producto">
          <CalcExplainer
            items={[explain('ingresos-tipo', plan, calculo)]}
            className="border-b border-border px-5 py-2"
          />
          <div className="divide-y divide-muted">
            {ingresosDetalle.map(([tipo, valor]) => (
              <AmountRow key={tipo} label={productLabel(tipo)} value={fmtMoney(valor)} />
            ))}
          </div>
        </SectionCard>
      )}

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
      {detail && (
        <FigureDetailModal
          figure={detail}
          start={summary.period_start}
          end={summary.period_end}
          onClose={() => setDetail(null)}
          onOpen={(target) => {
            setDetail(null)
            onOpenRecord?.(target)
          }}
        />
      )}
    </div>
  )
}
