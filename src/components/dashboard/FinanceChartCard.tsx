import type { ReactNode } from 'react'
import { FinanceBarChart, type FinancePeriod } from '@/components/dashboard/FinanceBarChart'
import { SectionCard } from '@/components/molecules/section-card'
import { ChartSkeleton } from '@/components/ui/skeleton'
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
  dateRange,
  titleSuffix,
  inPeriod,
  tall,
}: {
  snapshot: LocalSnapshot | undefined
  level: FinancePlanLevel | null
  facilityId: string | null
  today: string
  period: FinancePeriod
  onPeriodChange: (period: FinancePeriod) => void
  action?: ReactNode
  dateRange?: { start: string; end: string } | null
  titleSuffix?: string
  inPeriod?: string
  tall?: boolean
}) {
  const title = titleSuffix
    ? `Finanzas ${titleSuffix}`
    : period === '2'
      ? 'Finanzas: este mes y el anterior'
      : `Finanzas últimos ${period} meses`
  const subtitle = inPeriod
    ? `Ingresos, gastos y resultado ${inPeriod}, como en el Resumen de Finanzas.`
    : 'Ingresos, gastos y resultado de cada mes, como en el Resumen de Finanzas.'

  return (
    <SectionCard title={title} subtitle={subtitle} action={action} divided>
      {snapshot && level ? (
        <FinanceBarChart
          snapshot={snapshot}
          level={level}
          facilityId={facilityId}
          today={today}
          period={period}
          onPeriodChange={onPeriodChange}
          dateRange={dateRange}
          tall={tall}
        />
      ) : (
        <ChartSkeleton label="Cargando finanzas…" />
      )}
    </SectionCard>
  )
}
