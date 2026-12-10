import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { FinancePeriod } from '@/components/dashboard/FinanceBarChart'
import { FinanceChartCard } from '@/components/dashboard/FinanceChartCard'
import { useActiveFacility } from '@/context/facility-context'
import { todayInBogota } from '@/lib/dates'
import { readSnapshot } from '@/lib/localMetrics'
import type { FinancePlanLevel } from '@/features/finance/types'
import { useFinancePeriod } from '@/features/finance/useFinancePeriod'

/**
 * Income, expenses and result of each month in the active finance period, beside
 * how the period's result is made: the same chart as the Panel, from the local data.
 */
export function FinanceTrendCard({
  level,
  initialPeriod = '6',
}: {
  level: FinancePlanLevel
  initialPeriod?: FinancePeriod
}) {
  const snapshot = useLiveQuery(() => readSnapshot(), [])
  const { facilityId } = useActiveFacility()
  const [period, setPeriod] = useState<FinancePeriod>(initialPeriod)
  const { range, suffix, inPeriod } = useFinancePeriod('month')
  useEffect(() => {
    setPeriod(initialPeriod)
  }, [initialPeriod])
  return (
    <FinanceChartCard
      snapshot={snapshot}
      level={level}
      facilityId={facilityId}
      today={todayInBogota()}
      period={period}
      onPeriodChange={setPeriod}
      dateRange={range}
      titleSuffix={suffix}
      inPeriod={inPeriod}
    />
  )
}
