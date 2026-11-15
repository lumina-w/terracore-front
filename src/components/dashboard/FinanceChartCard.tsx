import type { ReactNode } from 'react'
import { FinanceBarChart } from '@/components/dashboard/FinanceBarChart'
import { SectionCard } from '@/components/molecules/section-card'
import { ChartSkeleton } from '@/components/ui/skeleton'
import type { ProductionPeriod } from '@/components/dashboard/productionSeries'
import type { FinancePlanLevel } from '@/features/finance/types'
import type { LocalSnapshot } from '@/lib/localMetrics'

export function FinanceChartCard({
  snapshot,
  level,
  facilityId,
  today,
  period,
  onPeriodChange,
  action,
}: {
  snapshot: LocalSnapshot | undefined
  level: FinancePlanLevel | null
  facilityId: string | null
  today: string
  period: ProductionPeriod
  onPeriodChange: (period: ProductionPeriod) => void
  action?: ReactNode
}) {
  return (
    <SectionCard
      title={`Finanzas últimos ${period} meses`}
      subtitle="Ingresos, gastos y resultado de cada mes, como en el Resumen de Finanzas."
      action={action}
      divided
    >
      {snapshot && level ? (
        <FinanceBarChart
          snapshot={snapshot}
          level={level}
          facilityId={facilityId}
          today={today}
          period={period}
          onPeriodChange={onPeriodChange}
        />
      ) : (
        <ChartSkeleton label="Cargando finanzas…" />
      )}
    </SectionCard>
  )
}
