import { Icon } from '@/components/ui/icon'
import { financeResources } from './resources'
import type { FinancePlanLevel } from './types'

// Same look as Button (`outline` / `primary`, size md): these are links to a file,
// and a <button> cannot open or download one.
const LINK_BASE =
  'inline-flex items-center justify-center gap-2 h-10 max-md:min-h-12 px-4 rounded-lg text-md font-semibold whitespace-nowrap ' +
  'transition-colors duration-[120ms] ease-[cubic-bezier(0.2,0,0.1,1)] ' +
  'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring active:scale-[0.97]'
const LINK_OUTLINE = `${LINK_BASE} bg-white text-foreground border border-border hover:bg-muted`
const LINK_PRIMARY = `${LINK_BASE} bg-primary text-white hover:bg-primary-hover`

export function ResourcesTab({ planLevel }: { planLevel: FinancePlanLevel }) {
  const resources = financeResources(planLevel)

  return (
    <div>
      <p className="m-0 mb-8 text-sm text-muted-foreground">
        Guías para entender las cifras de este módulo. Se abren también sin conexión.
      </p>
      <ul className="m-0 p-0 list-none grid gap-3">
        {resources.map((resource) => (
          <li
            key={resource.id}
            className="flex flex-col gap-4 rounded-xl border border-border bg-white p-5 md:flex-row md:items-center"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-primary-50 text-primary">
              <Icon name="file-text" size={22} />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <h3 className="m-0 text-base font-semibold text-foreground">{resource.title}</h3>
              <p className="m-0 text-sm text-muted-foreground">{resource.description}</p>
              <span className="text-xs text-muted-foreground">{resource.meta}</span>
            </div>
            <div className="flex flex-wrap gap-2 md:shrink-0">
              <a
                href={resource.href}
                target="_blank"
                rel="noopener noreferrer"
                className={LINK_OUTLINE}
              >
                <Icon name="eye" size={16} />
                Ver guía
              </a>
              <a href={resource.href} download={resource.fileName} className={LINK_PRIMARY}>
                <Icon name="download" size={16} />
                Descargar PDF
              </a>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
