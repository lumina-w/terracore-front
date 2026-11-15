import { useState } from 'react'
import { todayInBogota } from '@/lib/dates'
import { listPeriodRange, type ListPeriodKey } from './summaryPeriod'

export function useFinancePeriod(initial: ListPeriodKey = 'month') {
  const [period, setPeriod] = useState<ListPeriodKey>(initial)
  const [custom, setCustom] = useState({ from: '', to: '' })
  const today = todayInBogota()
  const range = listPeriodRange(period, today, custom)
  const invalidCustom =
    period === 'custom' && Boolean(custom.from && custom.to && custom.from > custom.to)

  return {
    period,
    setPeriod,
    custom,
    setCustom,
    today,
    range,
    invalidCustom,
  }
}
