import type React from 'react'
import { KpiCard } from '@/components/molecules/kpi-card'
import { SectionCard } from '@/components/molecules/section-card'
import { Icon } from '@/components/ui/icon'
import { fmtMoney, productLabel } from './format'
import { AmountRow, CardNote, NotComputedRow } from './ui'
import type { FinanceSummary } from './types'

function FinanceKpi({
  label,
  value,
  icon,
  tone,
}: {
  label: string
  value: number
  icon: string
  tone: 'income' | 'expense' | 'profit'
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
    />
  )
}

/** Secondary text under an amount row, for what the amount does or does not include. */
function RowHint({ children }: { children: React.ReactNode }) {
  return <p className="px-5 pb-3 -mt-1 text-xs text-muted-foreground">{children}</p>
}

export function SummaryTab({ summary }: { summary: FinanceSummary }) {
  const gastos = summary.gastos ?? null
  const isEnterprise = summary.plan_level === 'enterprise'
  const perdidas = summary.perdidas ?? 0
  const ingresosDetalle = Object.entries(summary.ingresos_detalle ?? {}).sort(
    ([, a], [, b]) => b - a,
  )

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <FinanceKpi
          label="Ingresos del mes"
          value={summary.ingresos_mes}
          icon="trending-up"
          tone="income"
        />
        <FinanceKpi
          label={gastos ? 'Gastos del mes' : 'Gastos salud animal'}
          value={gastos ? gastos.total : summary.gastos_salud_mes}
          icon={gastos ? 'receipt' : 'syringe'}
          tone="expense"
        />
        <FinanceKpi
          label="Utilidad estimada"
          value={summary.utilidad_estimada}
          icon="circle-dollar-sign"
          tone="profit"
        />
      </div>

      {ingresosDetalle.length > 0 && (
        <SectionCard title="Ingresos por tipo de producto">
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
            <AmountRow label="Salud animal" value={fmtMoney(gastos.salud)} />
            <AmountRow label="Insumos (compras)" value={fmtMoney(gastos.insumos)} />
            <AmountRow label="Producción" value={fmtMoney(gastos.produccion)} />
            <AmountRow
              label="Mantenimiento de herramientas"
              value={fmtMoney(gastos.herramientas)}
            />
            {isEnterprise ? (
              <div className="bg-muted">
                <AmountRow label="Total gastos" value={fmtMoney(gastos.total)} strong />
                <RowHint>
                  {`Suma las cuatro líneas de arriba más las pérdidas del período (${fmtMoney(perdidas)}), que se detallan más abajo. Las pérdidas ya están incluidas en este total: no se suman otra vez.`}
                </RowHint>
              </div>
            ) : (
              <AmountRow label="Total gastos" value={fmtMoney(gastos.total)} strong />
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
            <NotComputedRow label="Costos fijos" />
            <NotComputedRow label="Costos variables" />
            <div>
              <AmountRow label="Pérdidas" value={fmtMoney(perdidas)} negative={perdidas > 0} />
              <RowHint>
                Ya están incluidas en el total de gastos de arriba: no se suman otra vez.
              </RowHint>
            </div>
          </div>
        </SectionCard>
      )}

      <SectionCard title="Patrimonio estimado" subtitle="Valor actual de activos registrados">
        <div className="divide-y divide-muted">
          <AmountRow label="Valor inventario insumos" value={fmtMoney(summary.valor_inventario)} />
          <AmountRow label="Valor herramientas" value={fmtMoney(summary.valor_herramientas)} />
          <AmountRow label="Valor del hato" value={fmtMoney(summary.valor_hato)} />
          <AmountRow
            label="Total patrimonio"
            value={fmtMoney(summary.patrimonio_estimado)}
            strong
          />
        </div>
      </SectionCard>
    </div>
  )
}
