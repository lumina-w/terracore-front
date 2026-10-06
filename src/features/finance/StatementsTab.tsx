import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { SectionCard } from '@/components/molecules/section-card'
import { useEffect, useState } from 'react'
import { useFinanceStatements } from '@/hooks/useFinance'
import { LocalFigureNotice } from './LocalFigureNotice'
import { CalcExplainer } from './CalcExplainer'
import { explain } from './calculationGuide'
import { fmtDate, fmtMoney, fmtPeriod, productLabel } from './format'
import { hasLevel } from './tabs'
import {
  AmountRow,
  CardNote,
  EmptyState,
  Field,
  NotComputedRow,
  SelectNative,
  StateMessage,
} from './ui'
import type { FinancePlanLevel, Statement } from './types'

const PERIOD_TYPE_LABELS: Record<Statement['periodType'], string> = {
  mensual: 'Mensual',
  trimestral: 'Trimestral',
  anual: 'Anual',
  personalizado: 'Personalizado',
}

const PLAN_NAMES: Record<FinancePlanLevel, string> = {
  semilla: 'Semilla',
  profesional: 'Profesional',
  enterprise: 'Enterprise',
}

function StatementDetail({
  statement,
  currentLevel,
}: {
  statement: Statement
  currentLevel?: FinancePlanLevel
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
      <SectionCard
        title="Resultado del período"
        subtitle={`Generado el ${fmtDate(statement.generatedAt)}${statement.isClosed ? ' · Período cerrado' : ''}`}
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

      <SectionCard title="Gastos del período">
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
              label={hasLevel(statement.planLevel, 'profesional') ? 'Insumos (compras)' : 'Insumos'}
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
          {statement.toolExpenses !== null && (
            <AmountRow
              label="Mantenimiento de herramientas"
              value={fmtMoney(statement.toolExpenses)}
              explain={explain('gastos-herramientas', plan)}
            />
          )}
          {/* Always 0 in the backend for now, so flagged rather than shown. */}
          {statement.fixedCosts !== null && (
            <NotComputedRow label="Costos fijos" explain={explain('costos-desarrollo', plan)} />
          )}
          {statement.variableCosts !== null && <NotComputedRow label="Costos variables" />}
          {statement.lossTotal !== null && (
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
        </div>
      </SectionCard>

      <SectionCard title="Patrimonio al cierre del período">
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
  )
}

/**
 * `planLevel` is the tenant's current level, from the summary. It is only used
 * to explain rows generated on a lower plan; which lines a row carries comes
 * from the row itself (see `statementFromBackend`).
 */
export function StatementsTab({ planLevel }: { planLevel?: FinancePlanLevel } = {}) {
  const { statements, loading, error, errorStatus, refetch, source, hasPending } =
    useFinanceStatements()
  const [selectedId, setSelectedId] = useState('')

  useEffect(() => {
    if (statements.length && !statements.some((s) => s.id === selectedId)) {
      setSelectedId(statements[0].id)
    }
  }, [statements, selectedId])

  if (loading) return <StateMessage>Cargando histórico…</StateMessage>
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
          {!blocked && (
            <Button
              variant="secondary"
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
        <EmptyState icon="history" message="Todavía no hay períodos con datos registrados." />
      </SectionCard>
    )
  }

  const selected = statements.find((s) => s.id === selectedId) ?? statements[0]

  return (
    <div className="space-y-6">
      <LocalFigureNotice source={source} hasPending={hasPending} />
      <div className="max-w-sm">
        <Field id="finance-period" label="Período">
          <SelectNative
            id="finance-period"
            value={selected.id}
            onChange={setSelectedId}
            options={statements.map((s) => ({
              value: s.id,
              label: `${fmtPeriod(s.periodStart, s.periodEnd)} · ${PERIOD_TYPE_LABELS[s.periodType]}`,
            }))}
          />
        </Field>
      </div>
      <StatementDetail statement={selected} currentLevel={planLevel} />
    </div>
  )
}
