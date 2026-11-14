import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { FinanceBarChart } from '@/components/dashboard/FinanceBarChart'
import type { ProductionPeriod } from '@/components/dashboard/productionSeries'
import { SectionCard } from '@/components/molecules/section-card'
import { ChartSkeleton } from '@/components/ui/skeleton'
import { useActiveFacility } from '@/context/facility-context'
import { todayInBogota } from '@/lib/dates'
import { readSnapshot } from '@/lib/localMetrics'
import type { FinancePlanLevel } from './types'

/**
 * Income, expenses and result of each of the last months, beside how the period's
 * result is made: the same chart as the Panel, from the local data.
 */
export function FinanceTrendCard({ level }: { level: FinancePlanLevel }) {
  const snapshot = useLiveQuery(() => readSnapshot(), [])
  const { facilityId } = useActiveFacility()
  const [period, setPeriod] = useState<ProductionPeriod>('6')
  return (
    <SectionCard
      title={`Mes a mes: últimos ${period} meses`}
      subtitle="Cuánto entró, cuánto salió y qué te quedó cada mes."
      divided={false}
    >
      {snapshot ? (
        <FinanceBarChart
          snapshot={snapshot}
          level={level}
          facilityId={facilityId}
          today={todayInBogota()}
          period={period}
          onPeriodChange={setPeriod}
        />
      ) : (
        <ChartSkeleton label="Cargando finanzas…" />
      )}
    </SectionCard>
  )
}
