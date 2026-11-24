import { Button } from '@/components/ui/button'
import { useActiveFacility, useFacilityChoice } from '@/context/facility-context'
import { EmptyState } from '@/components/molecules/empty-state'
import { KpiCard, KpiDistribution, KpiEmpty } from '@/components/molecules/kpi-card'
import { SummaryCards } from '@/components/molecules/summary-cards'
import { TableSkeleton } from '@/components/ui/skeleton'
import { Icon } from '@/components/ui/icon'
import { Badge } from '@/components/ui/badge'
import { SectionCard } from '@/components/molecules/section-card'
import { ListPanel, ListPanelHeader, ListPanelTitle } from '@/components/shared/ListPanel'
import {
  ColumnHeads,
  DataHead,
  DataRow,
  DataTable,
  NameCell,
  TD,
} from '@/components/shared/DataTable'
import { useEffect, useMemo, useState } from 'react'
import { useFinanceStatements, useRangeStatement } from '@/hooks/useFinance'
import { FinancePeriodBar } from './FinancePeriodBar'
import { HISTORY_PERIODS } from '@/components/shared/periods'
import { todayInBogota } from '@/lib/dates'
import { addDaysISO, rangeErrorText, resolveHistoryRange, validateRange } from '@/lib/periodRange'
import { historyPeriodTitleSuffix } from './summaryPeriod'
import { CalcExplainer } from './CalcExplainer'
import { explain } from './calculationGuide'
import { fmtDate, fmtMoney, fmtPeriod, productLabel } from './format'
import { hasLevel } from './tabs'
import { AmountRow, CardNote, StateMessage } from './ui'
import type { FinancePlanLevel, Statement } from './types'
import { StatementHistoryCharts } from './StatementHistoryCharts'
import { col, useTableControls } from '@/components/shared/useTableControls'
import { ClearFiltersButton } from '@/components/molecules/module-actions'

const PLAN_NAMES: Record<FinancePlanLevel, string> = {
  semilla: 'Semilla',
  profesional: 'Profesional',
  enterprise: 'Enterprise',
}

function StatementKpiCards({
  statement,
  currentLevel,
  suffix = 'del período',
}: {
  statement: Statement
  currentLevel?: FinancePlanLevel
  suffix?: string
}) {
  const plan: FinancePlanLevel =
    currentLevel !== undefined && !hasLevel(currentLevel, statement.planLevel)
      ? currentLevel
      : statement.planLevel
  const ingresos = Object.entries(statement.revenueByProduct)
    .filter(([, value]) => value > 0)
    .sort(([, a], [, b]) => b - a)
  const gastos = [
    ['Animales', statement.animalExpenses],
    ['Insumos', statement.supplyExpenses ?? 0],
    ['Salud animal', statement.healthExpenses],
    ['Cultivos', statement.cropExpenses],
    ['Producción', statement.productionCosts ?? 0],
    ['Herramientas', hasLevel(plan, 'profesional') ? (statement.toolExpenses ?? 0) : 0],
  ]
    .filter(([, value]) => Number(value) > 0)
    .sort(([, a], [, b]) => Number(b) - Number(a)) as Array<[string, number]>
  const label = periodLabel(statement)

  return (
    <SummaryCards columns={3}>
      {(openCards) => (
        <>
          <KpiCard
            label={`Ingresos ${suffix}`}
            value={fmtMoney(statement.revenueTotal)}
            sub={label}
            icon={<Icon name="dollar-sign" size={20} />}
            status={{ kind: 'good', count: statement.revenueTotal }}
          >
            <KpiDistribution
              open={openCards}
              label="Por producto"
              max={4}
              empty={<KpiEmpty>Ningún ingreso financiero registrado en el período</KpiEmpty>}
              items={ingresos.map(([product, amount]) => ({
                key: product,
                label: productLabel(product),
                count: fmtMoney(amount),
                value: amount,
                icon: <Icon name="hand-coins" size={15} />,
                chipClass: 'bg-success-100 text-success-foreground',
                barClass: 'bg-success',
              }))}
            />
            <CalcExplainer items={[explain('ingresos', plan)]} />
          </KpiCard>
          <KpiCard
            label={`Gastos ${suffix}`}
            value={fmtMoney(statement.expensesTotal)}
            sub={label}
            icon={<Icon name="receipt" size={20} />}
            status={{ kind: 'alert', count: statement.expensesTotal }}
          >
            <KpiDistribution
              open={openCards}
              label="En qué se fue el gasto"
              max={4}
              empty={<KpiEmpty>Ningún gasto financiero registrado en el período</KpiEmpty>}
              items={gastos.map(([category, amount]) => ({
                key: category,
                label: category,
                count: fmtMoney(amount),
                value: amount,
                icon: <Icon name="receipt" size={15} />,
                chipClass: 'bg-destructive-100 text-destructive-900',
                barClass: 'bg-destructive',
              }))}
            />
            <CalcExplainer items={[explain('gastos-total', plan)]} />
          </KpiCard>
          <KpiCard
            label={`Utilidad neta ${suffix}`}
            value={fmtMoney(statement.netProfit)}
            sub={statement.isClosed ? 'Período cerrado' : 'Período abierto'}
            icon={<Icon name="trending-up" size={20} />}
            status={{ kind: 'sign', value: statement.netProfit }}
          >
            <KpiDistribution
              open={openCards}
              label="Ingresos contra gastos"
              empty={<KpiEmpty>Ningún movimiento financiero registrado en el período</KpiEmpty>}
              items={[
                {
                  key: 'in',
                  label: 'Ingresos',
                  count: fmtMoney(statement.revenueTotal),
                  value: statement.revenueTotal,
                  icon: <Icon name="arrow-down-left" size={15} />,
                  chipClass: 'bg-success-100 text-success-foreground',
                  barClass: 'bg-success',
                },
                {
                  key: 'out',
                  label: 'Gastos',
                  count: fmtMoney(statement.expensesTotal),
                  value: statement.expensesTotal,
                  icon: <Icon name="arrow-up-right" size={15} />,
                  chipClass: 'bg-destructive-100 text-destructive-900',
                  barClass: 'bg-destructive',
                },
              ]}
            />
            <CalcExplainer items={[explain('resultado-periodo', plan)]} />
          </KpiCard>
        </>
      )}
    </SummaryCards>
  )
}

function StatementDetail({
  statement,
  currentLevel,
  suffix = 'del período',
}: {
  statement: Statement
  currentLevel?: FinancePlanLevel
  suffix?: string
}) {
  // Herramientas is not part of Semilla: a period read on that plan hides it.
  const showTools =
    statement.toolsApplicable &&
    (currentLevel === undefined || hasLevel(currentLevel, 'profesional'))
  const equity = statement.estimatedEquity
  const ingresos = Object.entries(statement.revenueByProduct).sort(([, a], [, b]) => b - a)
  // A period generated before an upgrade only has the detail of its own plan:
  // say so, instead of leaving the missing lines to be read as an omission.
  // Explain the period with the lower of the plan it was generated on and the
  // current one: an older row only has the lines of its own plan, and after a
  // downgrade the screen hides what the current plan does not include.
  const plan: FinancePlanLevel =
    currentLevel !== undefined && !hasLevel(currentLevel, statement.planLevel)
      ? currentLevel
      : statement.planLevel
  const olderPlan =
    currentLevel !== undefined &&
    statement.planLevel !== currentLevel &&
    hasLevel(currentLevel, statement.planLevel)

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 items-start">
        <SectionCard
          title={`Resultado ${suffix}`}
          subtitle={
            statement.generatedAt
              ? `Generado el ${fmtDate(statement.generatedAt)}${statement.isClosed ? ' · Período cerrado' : ''}`
              : fmtPeriod(statement.periodStart, statement.periodEnd)
          }
        >
          <div className="divide-y divide-muted">
            <AmountRow
              label="Ingresos"
              value={fmtMoney(statement.revenueTotal)}
              explain={explain('ingresos', plan)}
            />
            <AmountRow
              label="Gastos"
              value={fmtMoney(statement.expensesTotal)}
              explain={explain('gastos-total', plan)}
            />
            <AmountRow
              label="Utilidad neta"
              value={fmtMoney(statement.netProfit)}
              strong
              negative={statement.netProfit < 0}
              explain={explain('resultado-periodo', plan)}
            />
          </div>
        </SectionCard>

        <SectionCard title={`Gastos ${suffix}`}>
          {olderPlan && (
            <CardNote>
              {`Este período se generó con el plan ${PLAN_NAMES[statement.planLevel] ?? statement.planLevel}: solo incluye el detalle de gastos que ese plan calculaba.`}
            </CardNote>
          )}
          <div className="divide-y divide-muted">
            {/* The five categories show in every plan; a statement generated before a
                category existed shows 0 in it. */}
            <AmountRow
              label="Animales"
              value={fmtMoney(statement.animalExpenses)}
              explain={explain('gastos-animales', plan)}
            />
            {statement.supplyExpenses !== null && (
              <AmountRow
                label="Insumos consumidos"
                value={fmtMoney(statement.supplyExpenses)}
                explain={explain('gastos-insumos', plan)}
              />
            )}
            <AmountRow
              label="Salud animal"
              value={fmtMoney(statement.healthExpenses)}
              explain={explain('gastos-salud', plan)}
            />
            <AmountRow
              label="Cultivos"
              value={fmtMoney(statement.cropExpenses)}
              explain={explain('gastos-cultivos', plan)}
            />
            {statement.productionCosts !== null && (
              <AmountRow
                label="Producción"
                value={fmtMoney(statement.productionCosts)}
                explain={explain('gastos-produccion', plan)}
              />
            )}
            {statement.toolExpenses !== null && hasLevel(plan, 'profesional') && (
              <AmountRow
                label="Mantenimiento de herramientas"
                value={fmtMoney(statement.toolExpenses)}
                explain={explain('gastos-herramientas', plan)}
              />
            )}
            {statement.lossTotal !== null && hasLevel(plan, 'profesional') && (
              <AmountRow
                label="Pérdidas"
                value={fmtMoney(statement.lossTotal)}
                negative={statement.lossTotal > 0}
                explain={explain('perdidas', plan)}
              />
            )}
            <AmountRow
              label="Total gastos"
              value={fmtMoney(statement.expensesTotal)}
              strong
              explain={explain('gastos-total', plan)}
            />
            {/* A split of the total above (losses apart), so they come after it and add nothing. */}
            {statement.fixedCosts !== null && hasLevel(plan, 'enterprise') && (
              <AmountRow
                label="De ellos, costos fijos"
                value={fmtMoney(statement.fixedCosts)}
                explain={explain('costos-fijos', plan)}
              />
            )}
            {statement.variableCosts !== null && hasLevel(plan, 'enterprise') && (
              <AmountRow
                label="De ellos, costos variables"
                value={fmtMoney(statement.variableCosts)}
                explain={explain('costos-variables', plan)}
              />
            )}
          </div>
        </SectionCard>

        <SectionCard title="Patrimonio al día de hoy">
          <CardNote>
            {statement.equityNote ??
              'El patrimonio es el valor actual de la finca al día de hoy y no se ve afectado por los filtros de período.'}
          </CardNote>
          <div className="divide-y divide-muted">
            <AmountRow
              label="Valor inventario insumos"
              value={fmtMoney(statement.inventoryValue)}
              explain={explain('inventario', plan)}
            />
            {showTools && (
              <AmountRow
                label="Valor herramientas"
                value={fmtMoney(statement.toolsValue)}
                explain={explain('herramientas', plan)}
              />
            )}
            <AmountRow
              label="Valor del hato"
              value={fmtMoney(statement.livestockValue)}
              explain={explain('hato', plan)}
            />
            <AmountRow
              label="Total patrimonio"
              value={fmtMoney(equity)}
              strong
              explain={explain('patrimonio-cierre', plan)}
            />
          </div>
        </SectionCard>
      </div>

      {(statement.animalSales > 0 || ingresos.length > 0) && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 items-start">
          {statement.animalSales > 0 && (
            <SectionCard title="Ingresos por origen">
              <div className="divide-y divide-muted">
                <AmountRow
                  label="Ventas de producción"
                  value={fmtMoney(statement.revenueTotal - statement.animalSales)}
                  explain={explain('ingresos-produccion', plan)}
                />
                <AmountRow
                  label="Ventas de animales"
                  value={fmtMoney(statement.animalSales)}
                  explain={explain('ingresos-animales', plan)}
                />
              </div>
            </SectionCard>
          )}

          {ingresos.length > 0 && (
            <SectionCard title="Ingresos por tipo de producto">
              <CalcExplainer
                items={[explain('ingresos-tipo', plan)]}
                className="border-b border-border px-5 py-2"
              />
              <div className="divide-y divide-muted">
                {ingresos.map(([tipo, valor]) => (
                  <AmountRow key={tipo} label={productLabel(tipo)} value={fmtMoney(valor)} />
                ))}
              </div>
            </SectionCard>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * `planLevel` is the tenant's current level, from the summary. It is only used
 * to explain rows generated on a lower plan; which lines a row carries comes
 * from the row itself (see `statementFromBackend`).
 *
 * Both the monthly list and the ranges follow the facility picked in the header
 * (the hooks send `?facility=`). `onConsolidatedOnly` tells the page when that
 * could not be honoured, because the backend is one from before the history
 * existed per facility: what is on screen is then the consolidated history, and
 * the page has to label it as such.
 */
export function StatementsTab({
  planLevel,
  onConsolidatedOnly,
}: {
  planLevel?: FinancePlanLevel
  onConsolidatedOnly?: (consolidatedOnly: boolean) => void
} = {}) {
  const [period, setPeriod] = useState('month')
  const today = todayInBogota()
  const [customFrom, setCustomFrom] = useState(() => addDaysISO(todayInBogota(), -29))
  const [customTo, setCustomTo] = useState(() => todayInBogota())
  const customErrors = period === 'custom' ? validateRange(customFrom, customTo, today) : null
  const range = period === 'month' ? null : resolveHistoryRange(period, customFrom, customTo, today)

  const monthly = useFinanceStatements()
  const ranged = useRangeStatement(range?.start ?? null, range?.end ?? null)

  const consolidatedOnly = monthly.consolidatedOnly || ranged.consolidatedOnly
  useEffect(() => {
    onConsolidatedOnly?.(consolidatedOnly)
  }, [consolidatedOnly, onConsolidatedOnly])
  // Leaving the tab forgets it: the next visit finds out again.
  useEffect(() => () => onConsolidatedOnly?.(false), [onConsolidatedOnly])

  // A user limited to some facilities is refused the consolidated history, and
  // the history of a facility that is not theirs (403): there is no period to
  // choose, so the control is not offered. With one of their facilities picked
  // in the header neither request is refused and the control is back.
  const restricted = monthly.errorStatus === 403 || ranged.errorStatus === 403
  const serverError = rangeErrorText(ranged.fieldErrors ?? null)

  const bar = restricted ? null : (
    <FinancePeriodBar
      ariaLabel="Período"
      period={period}
      onPeriodChange={setPeriod}
      custom={{ from: customFrom, to: customTo }}
      onCustomChange={({ from, to }) => {
        setCustomFrom(from)
        setCustomTo(to)
      }}
      today={today}
      options={HISTORY_PERIODS}
      error={period === 'custom' ? (rangeErrorText(customErrors) ?? serverError) : null}
    />
  )

  return (
    <div className="space-y-6">
      {bar}
      {period === 'month' || monthly.errorStatus === 403 ? (
        // Also for a range the account may not see: one explanation, the list's.
        <MonthlyHistory planLevel={planLevel} history={monthly} />
      ) : ranged.errorStatus === 403 ? (
        // The server's own words, no retry: the account is limited to some facilities.
        <StateMessage tone="error">{ranged.error}</StateMessage>
      ) : (
        <RangeView
          range={range}
          planLevel={planLevel}
          data={ranged}
          suffix={historyPeriodTitleSuffix(period, { from: customFrom, to: customTo })}
        />
      )}
    </div>
  )
}

/** The figures of a date range: from the server online, from Dexie offline. */
function RangeView({
  range,
  planLevel,
  data,
  suffix = 'del período',
}: {
  range: { start: string; end: string } | null
  planLevel?: FinancePlanLevel
  data: ReturnType<typeof useRangeStatement>
  suffix?: string
}) {
  const { statement, loading, error, fieldErrors } = data
  if (!range) {
    return <StateMessage>Elige las dos fechas del rango para ver los resultados.</StateMessage>
  }
  if (loading) return <TableSkeleton rows={5} label="Cargando resultados…" />
  // The field messages are already under the date pickers.
  if (error && !fieldErrors)
    return <StateMessage tone="error">No se pudo cargar el período: {error}</StateMessage>
  if (!statement) return null
  return (
    <div className="space-y-6">
      <StatementKpiCards statement={statement} currentLevel={planLevel} suffix={suffix} />
      <StatementDetail statement={statement} currentLevel={planLevel} suffix={suffix} />
    </div>
  )
}

function periodLabel(statement: Statement): string {
  return fmtPeriod(statement.periodStart, statement.periodEnd)
}

function MonthlyHistory({
  planLevel,
  history,
}: {
  planLevel?: FinancePlanLevel
  history: ReturnType<typeof useFinanceStatements>
}) {
  const { statements, loading, error, errorStatus, refetch } = history
  const [selectedId, setSelectedId] = useState('')
  const { facilityId } = useActiveFacility()
  const canChooseFacility = useFacilityChoice()

  useEffect(() => {
    if (statements.length && !statements.some((s) => s.id === selectedId)) {
      setSelectedId(statements[0].id)
    }
  }, [statements, selectedId])
  const today = todayInBogota()
  const columns = useMemo(
    () => [
      col<Statement>({
        key: 'period',
        label: 'Período',
        filter: 'date',
        maxDate: today,
        value: (s) => s.periodEnd,
      }),
      col<Statement>({
        key: 'income',
        label: 'Ingresos',
        filter: 'number',
        format: 'money',
        value: (s) => s.revenueTotal,
      }),
      col<Statement>({
        key: 'expenses',
        label: 'Gastos',
        filter: 'number',
        format: 'money',
        value: (s) => s.expensesTotal,
      }),
      col<Statement>({
        key: 'result',
        label: 'Utilidad neta',
        filter: 'number',
        format: 'money',
        value: (s) => s.netProfit,
      }),
      col<Statement>({
        key: 'status',
        label: 'Estado',
        filter: 'list',
        search: false,
        options: ['Cerrado', 'Abierto'],
        value: (s) => (s.isClosed ? 'Cerrado' : 'Abierto'),
      }),
    ],
    [today],
  )
  const table = useTableControls(statements, columns, {}, { key: 'period', dir: 'desc' })

  if (loading) return <TableSkeleton rows={5} label="Cargando histórico…" />
  if (error) {
    const blocked = errorStatus === 403
    return (
      <SectionCard title="Histórico de resultados">
        <div className="flex flex-col items-center gap-3 px-5 py-8 text-center">
          <Icon name={blocked ? 'lock' : 'triangle-alert'} size={22} />
          <p className="m-0 text-sm text-destructive-900">
            {blocked
              ? 'No tienes acceso al histórico de resultados con tu plan o tu rol actual. Si crees que es un error, pide al administrador que revise tus permisos.'
              : `No se pudo cargar el histórico: ${error}`}
          </p>
          {/* Refused on "all facilities" only: the history of each of their own is open. */}
          {blocked && facilityId === null && canChooseFacility && (
            <p className="m-0 text-sm text-muted-foreground">
              Si tu usuario está limitado a algunas sedes, elige una de ellas en el selector de sede
              para ver su histórico.
            </p>
          )}
          {!blocked && (
            <Button
              variant="outline"
              iconLeft={<Icon name="refresh-cw" size={14} />}
              onClick={refetch}
            >
              Reintentar
            </Button>
          )}
        </div>
      </SectionCard>
    )
  }

  if (!statements.length) {
    return (
      <SectionCard title="Histórico de resultados">
        <EmptyState
          icon="history"
          title="Sin períodos registrados"
          description="Cuando registres movimientos, cada mes aparecerá aquí."
        />
      </SectionCard>
    )
  }

  const selected = statements.find((s) => s.id === selectedId) ?? statements[0]
  return (
    <div className="space-y-6">
      <StatementKpiCards statement={selected} currentLevel={planLevel} />
      <ListPanel
        toolbar={
          <ListPanelHeader>
            <ListPanelTitle
              title="Períodos registrados"
              subtitle={`${statements.length} período${statements.length === 1 ? '' : 's'} disponible${statements.length === 1 ? '' : 's'}`}
            />
            {table.isDirty && <ClearFiltersButton onClick={table.reset} />}
          </ListPanelHeader>
        }
      >
        <DataTable isEmpty={table.rows.length === 0}>
          <DataHead>
            <ColumnHeads columns={columns} controls={table} />
          </DataHead>
          <tbody>
            {table.rows.map((statement) => (
              <DataRow key={statement.id} selected={statement.id === selected.id}>
                <NameCell
                  name={periodLabel(statement)}
                  onOpen={() => setSelectedId(statement.id)}
                />
                <td className={`${TD} text-right tabular-nums`}>
                  {fmtMoney(statement.revenueTotal)}
                </td>
                <td className={`${TD} text-right tabular-nums`}>
                  {fmtMoney(statement.expensesTotal)}
                </td>
                <td className={`${TD} text-right tabular-nums`}>
                  <Badge tone={statement.netProfit < 0 ? 'error' : 'success'} dot={false}>
                    {fmtMoney(statement.netProfit)}
                  </Badge>
                </td>
                <td className={TD}>
                  <Badge tone={statement.isClosed ? 'neutral' : 'info'}>
                    {statement.isClosed ? 'Cerrado' : 'Abierto'}
                  </Badge>
                </td>
              </DataRow>
            ))}
          </tbody>
        </DataTable>
      </ListPanel>
      <StatementHistoryCharts
        statements={statements}
        selected={selected}
        onSelectStatement={setSelectedId}
      />
      <StatementDetail statement={selected} currentLevel={planLevel} />
    </div>
  )
}
