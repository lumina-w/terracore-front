import { useId, useState } from 'react'
import { InfoCard, InfoCardSection } from '@/components/molecules/info-card'
import { Icon } from '@/components/ui/icon'
import { TextAction } from '@/components/ui/text-action'
import { cn } from '@/lib/utils'
import type { Explanation } from '@/features/finance/calculationGuide'

/**
 * "¿Cómo se calcula?" dropdown that lives inside a card. The button toggles an
 * `InfoCard` in the same card with where the value comes from, the formula in words,
 * what the plan changes and a small example. With several items (a table card)
 * each one gets its own heading.
 */
export function CalcExplainer({
  items,
  className,
}: {
  items: Array<Explanation | null | undefined>
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const uid = useId()
  const list = items.filter((i): i is Explanation => Boolean(i))
  if (list.length === 0) return null
  const buttonId = `${uid}-btn`
  const panelId = `${uid}-panel`
  const many = list.length > 1

  return (
    <div className={cn('pt-5 [[data-kpi-card]_&]:pt-0', className)}>
      <TextAction
        id={buttonId}
        size="xs"
        tone="accent"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="min-h-8 rounded-md focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
        icon={<Icon name="calculator" size={14} />}
      >
        ¿Cómo se calcula?
      </TextAction>
      <div
        id={panelId}
        role="region"
        aria-labelledby={buttonId}
        inert={!open}
        className={cn(
          'grid transition-[grid-template-rows,opacity] duration-200 ease-standard motion-reduce:transition-none',
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <InfoCard className="mt-1">
            {list.map((e) => (
              <InfoCardSection
                key={e.key}
                title={many ? e.label : undefined}
                lead={e.how}
                items={[
                  ...(e.formula ? [{ key: 'formula', label: 'Fórmula', content: e.formula }] : []),
                  { key: 'sources', label: 'Viene de', content: e.sources },
                  ...(e.planNote
                    ? [{ key: 'planNote', label: 'En tu plan', content: e.planNote }]
                    : []),
                  ...(e.example ? [{ key: 'example', label: 'Ejemplo', content: e.example }] : []),
                ]}
              />
            ))}
          </InfoCard>
        </div>
      </div>
    </div>
  )
}
