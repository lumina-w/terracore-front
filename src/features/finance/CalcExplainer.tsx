import { useId, useState } from 'react'
import { Icon } from '@/components/ui/icon'
import { cn } from '@/lib/utils'
import type { Explanation } from './calculationGuide'

function Line({ label, children }: { label: string; children: string }) {
  return (
    <p className="m-0">
      <span className="font-semibold text-foreground">{label}: </span>
      {children}
    </p>
  )
}

/**
 * "¿Cómo se calcula?" dropdown that lives inside a card. The button toggles a
 * panel in the same card with where the value comes from, the formula in words,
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
    <div className={className}>
      <button
        type="button"
        id={buttonId}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md text-xs font-medium text-primary',
          'hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
        )}
      >
        ¿Cómo se calcula?
        <Icon
          name="chevron-down"
          size={14}
          className={cn(
            'transition-transform duration-200 ease-standard motion-reduce:transition-none',
            open && 'rotate-180',
          )}
        />
      </button>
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
          <div className="mt-1 flex flex-col gap-3 rounded-lg bg-muted px-3.5 py-3 text-xs leading-relaxed text-muted-foreground">
            {list.map((e) => (
              <div key={e.key} className="flex flex-col gap-1">
                {many && <p className="m-0 text-xs font-semibold text-foreground">{e.label}</p>}
                <p className="m-0">{e.how}</p>
                {e.formula && <Line label="Fórmula">{e.formula}</Line>}
                <Line label="Viene de">{e.sources}</Line>
                {e.planNote && <Line label="En tu plan">{e.planNote}</Line>}
                {e.example && <Line label="Ejemplo">{e.example}</Line>}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
