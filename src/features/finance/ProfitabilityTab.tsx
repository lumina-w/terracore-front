import { FinancePeriodBar } from '@/features/finance/FinancePeriodBar'
import { useFinancePeriod } from '@/features/finance/useFinancePeriod'
import { LoteCostsTab } from '@/features/finance/LoteCostsTab'
import { useModuleAccess } from '@/hooks/useModuleAccess'
import { EntityProfitabilityTab } from '@/features/finance/EntityProfitabilityTab'

/**
 * The Rentabilidad tab. `tabs.ts` only shows it from Profesional, the plan the
 * backend opens `batch-costs/` and the animal and crop endpoints to.
 */
export function ProfitabilityTab() {
  const periodFilter = useFinancePeriod('month')
  const access = useModuleAccess()

  return (
    <div className="space-y-6">
      <FinancePeriodBar
        ariaLabel="Período de rentabilidad"
        period={periodFilter.period}
        onPeriodChange={periodFilter.setPeriod}
        custom={periodFilter.custom}
        onCustomChange={periodFilter.setCustom}
        today={periodFilter.today}
      />
      <LoteCostsTab
        periodRange={periodFilter.range}
        period={periodFilter.period}
        custom={periodFilter.custom}
      />
      {/* Below the batch list and out of the period: the backend answers these per
          animal and per crop over its whole life, with no date range. */}
      <EntityProfitabilityTab animals={access.animals} crops={access.crops} />
    </div>
  )
}
