import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { FinanceChartCard } from '@/components/dashboard/FinanceChartCard'
import type { ProductionPeriod } from '@/components/dashboard/productionSeries'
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
    <FinanceChartCard
      snapshot={snapshot}
      level={level}
      facilityId={facilityId}
      today={todayInBogota()}
      period={period}
      onPeriodChange={setPeriod}
    />
  )
}
