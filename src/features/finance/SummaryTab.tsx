import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { fmtMoney, productLabel } from './format'
import { AmountRow, CardNote, NotComputedRow, SectionCard } from './ui'
import type { FinanceSummary } from './types'

function KpiCard({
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
  const positive = value >= 0
  const color =
    tone === 'income'
      ? 'text-success-foreground'
      : tone === 'expense'
        ? 'text-destructive-900'
        : positive
          ? 'text-success-foreground'
          : 'text-destructive-900'
  const bg =
    tone === 'income' ? 'bg-success-100' : tone === 'expense' ? 'bg-destructive-100' : 'bg-muted'

  return (
    <div className={cn('rounded-xl border border-border p-5', bg)}>
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          {label}
        </span>
        <div className="w-8 h-8 rounded-md bg-black/5 flex items-center justify-center">
          <Icon name={icon} size={16} className={color} />
        </div>
      </div>
      <p className={cn('text-2xl font-bold', color)}>{fmtMoney(value)}</p>
    </div>
  )
}

export function SummaryTab({ summary }: { summary: FinanceSummary }) {
  const gastos = summary.gastos ?? null
  const isEnterprise = summary.plan_level === 'enterprise'
  const ingresosDetalle = Object.entries(summary.ingresos_detalle ?? {}).sort(
    ([, a], [, b]) => b - a,
  )

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <KpiCard
          label="Ingresos del mes"
          value={summary.ingresos_mes}
          icon="trending-up"
          tone="income"
        />
        <KpiCard
          label={gastos ? 'Gastos del mes' : 'Gastos salud animal'}
          value={gastos ? gastos.total : summary.gastos_salud_mes}
          icon={gastos ? 'receipt' : 'syringe'}
          tone="expense"
        />
        <KpiCard
          label="Utilidad estimada"
          value={summary.utilidad_estimada}
          icon="circle-dollar-sign"
          tone="profit"
        />
      </div>

      {ingresosDetalle.length > 0 && (
        <SectionCard title="Ingresos por tipo de producto">
          <div className="divide-y divide-border">
            {ingresosDetalle.map(([tipo, valor]) => (
              <AmountRow key={tipo} label={productLabel(tipo)} value={fmtMoney(valor)} />
            ))}
          </div>
        </SectionCard>
      )}

      {gastos && (
        <SectionCard title="Gastos detallados" subtitle="Desglose del gasto del período por origen">
          <div className="divide-y divide-border">
            <AmountRow label="Salud animal" value={fmtMoney(gastos.salud)} />
            <AmountRow label="Insumos (compras)" value={fmtMoney(gastos.insumos)} />
            <AmountRow label="Producción" value={fmtMoney(gastos.produccion)} />
            <AmountRow
              label="Mantenimiento de herramientas"
              value={fmtMoney(gastos.herramientas)}
            />
            <AmountRow label="Total gastos" value={fmtMoney(gastos.total)} strong />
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
          <div className="divide-y divide-border">
            <NotComputedRow label="Costos fijos" />
            <NotComputedRow label="Costos variables" />
            <AmountRow
              label="Pérdidas"
              value={fmtMoney(summary.perdidas ?? 0)}
              negative={(summary.perdidas ?? 0) > 0}
            />
          </div>
        </SectionCard>
      )}

      <SectionCard title="Patrimonio estimado" subtitle="Valor actual de activos registrados">
        <div className="divide-y divide-border">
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
