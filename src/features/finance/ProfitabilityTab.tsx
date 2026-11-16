import { FinancePeriodBar } from './FinancePeriodBar'
import { useFinancePeriod } from './useFinancePeriod'
import { LoteCostsTab } from './LoteCostsTab'
import { hasLevel } from './tabs'
import { StateMessage } from './ui'
import type { FinancePlanLevel } from './types'

/**
 * The Rentabilidad tab: calculated per production batch (`batch-costs/`) from
 * Profesional, the plan the backend opens that endpoint to.
 */
export function ProfitabilityTab({ planLevel }: { planLevel: FinancePlanLevel }) {
  const periodFilter = useFinancePeriod('month')
  const showLotes = hasLevel(planLevel, 'profesional')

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
      {showLotes ? (
        <LoteCostsTab
          periodRange={periodFilter.range}
          period={periodFilter.period}
          custom={periodFilter.custom}
        />
      ) : (
        <StateMessage>
          La rentabilidad por lote está disponible a partir del plan Profesional.
        </StateMessage>
      )}
    </div>
  )
}
