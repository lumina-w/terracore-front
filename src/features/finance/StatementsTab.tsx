import { useEffect, useState } from 'react'
import { useFinanceStatements } from '@/hooks/useFinance'
import { fmtDate, fmtMoney, fmtPeriod, productLabel } from './format'
import { AmountRow, EmptyState, Field, SectionCard, SelectNative, StateMessage } from './ui'
import type { Statement } from './types'

const PERIOD_TYPE_LABELS: Record<Statement['periodType'], string> = {
  mensual: 'Mensual',
  trimestral: 'Trimestral',
  anual: 'Anual',
  personalizado: 'Personalizado',
}

function StatementDetail({ statement }: { statement: Statement }) {
  const ingresos = Object.entries(statement.revenueByProduct).sort(([, a], [, b]) => b - a)

  return (
    <div className="space-y-6">
      <SectionCard
        title="Resultado del período"
        subtitle={`Generado el ${fmtDate(statement.generatedAt)}${statement.isClosed ? ' · Período cerrado' : ''}`}
      >
        <div className="divide-y divide-border">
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
          <div className="divide-y divide-border">
            {ingresos.map(([tipo, valor]) => (
              <AmountRow key={tipo} label={productLabel(tipo)} value={fmtMoney(valor)} />
            ))}
          </div>
        </SectionCard>
      )}

      <SectionCard title="Gastos del período">
        <div className="divide-y divide-border">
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
          {statement.fixedCosts !== null && (
            <AmountRow label="Costos fijos" value={fmtMoney(statement.fixedCosts)} />
          )}
          {statement.variableCosts !== null && (
            <AmountRow label="Costos variables" value={fmtMoney(statement.variableCosts)} />
          )}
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
        <div className="divide-y divide-border">
          <AmountRow label="Valor inventario insumos" value={fmtMoney(statement.inventoryValue)} />
          <AmountRow label="Valor herramientas" value={fmtMoney(statement.toolsValue)} />
          <AmountRow label="Valor del hato" value={fmtMoney(statement.livestockValue)} />
          <AmountRow label="Total patrimonio" value={fmtMoney(statement.estimatedEquity)} strong />
        </div>
      </SectionCard>
    </div>
  )
}

export function StatementsTab() {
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
      <StatementDetail statement={selected} />
    </div>
  )
}
