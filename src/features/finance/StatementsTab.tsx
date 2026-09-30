import { SectionCard } from '@/components/molecules/section-card'
import { useEffect, useState } from 'react'
import { useFinanceStatements } from '@/hooks/useFinance'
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
  const ingresos = Object.entries(statement.revenueByProduct).sort(([, a], [, b]) => b - a)
  // A period generated before an upgrade only has the detail of its own plan:
  // say so, instead of leaving the missing lines to be read as an omission.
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
          <AmountRow label="Ingresos" value={fmtMoney(statement.revenueTotal)} />
          <AmountRow label="Gastos" value={fmtMoney(statement.expensesTotal)} />
          <AmountRow
            label="Utilidad neta"
            value={fmtMoney(statement.netProfit)}
            strong
            negative={statement.netProfit < 0}
          />
        </div>
      </SectionCard>

      {ingresos.length > 0 && (
        <SectionCard title="Ingresos por tipo de producto">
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
          <AmountRow label="Salud animal" value={fmtMoney(statement.healthExpenses)} />
          {statement.supplyExpenses !== null && (
            <AmountRow label="Insumos (compras)" value={fmtMoney(statement.supplyExpenses)} />
          )}
          {statement.productionCosts !== null && (
            <AmountRow label="Producción" value={fmtMoney(statement.productionCosts)} />
          )}
          {statement.toolExpenses !== null && (
            <AmountRow
              label="Mantenimiento de herramientas"
              value={fmtMoney(statement.toolExpenses)}
            />
          )}
          {/* Always 0 in the backend for now, so flagged rather than shown. */}
          {statement.fixedCosts !== null && <NotComputedRow label="Costos fijos" />}
          {statement.variableCosts !== null && <NotComputedRow label="Costos variables" />}
          {statement.lossTotal !== null && (
            <AmountRow
              label="Pérdidas"
              value={fmtMoney(statement.lossTotal)}
              negative={statement.lossTotal > 0}
            />
          )}
          <AmountRow label="Total gastos" value={fmtMoney(statement.expensesTotal)} strong />
        </div>
      </SectionCard>

      <SectionCard title="Patrimonio al cierre del período">
        <div className="divide-y divide-muted">
          <AmountRow label="Valor inventario insumos" value={fmtMoney(statement.inventoryValue)} />
          <AmountRow label="Valor herramientas" value={fmtMoney(statement.toolsValue)} />
          <AmountRow label="Valor del hato" value={fmtMoney(statement.livestockValue)} />
          <AmountRow label="Total patrimonio" value={fmtMoney(statement.estimatedEquity)} strong />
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
  const { statements, loading, error } = useFinanceStatements()
  const [selectedId, setSelectedId] = useState('')

  useEffect(() => {
    if (statements.length && !statements.some((s) => s.id === selectedId)) {
      setSelectedId(statements[0].id)
    }
  }, [statements, selectedId])

  if (loading) return <StateMessage>Cargando histórico…</StateMessage>
  if (error)
    return <StateMessage tone="error">No se pudo cargar el histórico: {error}</StateMessage>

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
