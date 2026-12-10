import { createContext, createElement, useContext, useState, type ReactNode } from 'react'
import { todayInBogota } from '@/lib/dates'
import {
  inPeriodPhrase,
  listPeriodRange,
  periodTitleSuffix,
  type ListPeriodKey,
} from '@/features/finance/summaryPeriod'

type FinancePeriodContextValue = {
  period: ListPeriodKey
  setPeriod: (next: ListPeriodKey) => void
  custom: { from: string; to: string }
  setCustom: (next: { from: string; to: string }) => void
}

const FinancePeriodContext = createContext<FinancePeriodContextValue | null>(null)

/** Shares the selected finance period filter across tabs in the module. */
export function FinancePeriodProvider({
  initial = 'month',
  children,
}: {
  initial?: ListPeriodKey
  children: ReactNode
}) {
  const [period, setPeriod] = useState<ListPeriodKey>(initial)
  const [custom, setCustom] = useState({ from: '', to: '' })
  return createElement(
    FinancePeriodContext.Provider,
    { value: { period, setPeriod, custom, setCustom } },
    children,
  )
}

/**
 * Global finance period hook: reads from `FinancePeriodProvider` when mounted inside
 * the module, or falls back to local state when a tab is rendered standalone.
 */
export function useFinancePeriod(initial: ListPeriodKey = 'month') {
  const ctx = useContext(FinancePeriodContext)
  const [localPeriod, setLocalPeriod] = useState<ListPeriodKey>(initial)
  const [localCustom, setLocalCustom] = useState({ from: '', to: '' })

  const period = ctx ? ctx.period : localPeriod
  const setPeriod = ctx ? ctx.setPeriod : setLocalPeriod
  const custom = ctx ? ctx.custom : localCustom
  const setCustom = ctx ? ctx.setCustom : setLocalCustom

  const today = todayInBogota()
  const range = listPeriodRange(period, today, custom)
  const invalidCustom =
    period === 'custom' && Boolean(custom.from && custom.to && custom.from > custom.to)
  const suffix = periodTitleSuffix(period, custom)
  const inPeriod = inPeriodPhrase(period, custom)

  return {
    period,
    setPeriod,
    custom,
    setCustom,
    today,
    range,
    invalidCustom,
    suffix,
    inPeriod,
    barProps: {
      period,
      onPeriodChange: setPeriod,
      custom,
      onCustomChange: setCustom,
      today,
    },
    chartProps: {
      period,
      custom,
      range,
    },
  }
}
