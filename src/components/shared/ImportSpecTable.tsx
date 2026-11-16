import { useState } from 'react'
import { InfoCard } from '@/components/molecules/info-card'
import { Badge } from '@/components/ui/badge'
import { Icon } from '@/components/ui/icon'
import { TextAction } from '@/components/ui/text-action'
import { cn } from '@/lib/utils'
import { DATA_TYPE_LABEL, type ImportColumnSpec } from './importSpec'
import { RuleList } from './RuleList'

const TH =
  'text-left px-3 py-2 font-semibold whitespace-nowrap text-2xs uppercase tracking-[0.06em] text-muted-foreground'

/** The same red asterisk the form labels use, with text for screen readers. */
export function RequiredMark() {
  return (
    <>
      <span aria-hidden="true" className="ml-0.5 font-bold text-accent">
        *
      </span>
      <span className="sr-only"> (obligatoria)</span>
    </>
  )
}

/** Same "(opcional)" hint the form labels use, for non-required CSV columns. */
function OptionalMark() {
  return <span className="ml-1 font-normal text-muted-foreground">(opcional)</span>
}

/** The key of the asterisk, shown under the title of the import modal. */
export function RequiredLegend({ className = 'mt-2' }: { className?: string }) {
  return (
    <span className={cn('block', className)}>
      <span aria-hidden="true" className="font-bold text-accent">
        *
      </span>{' '}
      Columna obligatoria
    </span>
  )
}

/** The Ejemplo cell: the value, or why the example leaves it blank, never an empty cell. */
function ExampleView({ spec }: { spec: ImportColumnSpec }) {
  return spec.ex.trim() ? (
    <>{spec.ex}</>
  ) : (
    <span className="font-sans italic text-muted-foreground">{spec.exEmpty ?? 'Vacía'}</span>
  )
}

const typeTone = (type: ImportColumnSpec['type']) =>
  type === 'text' || type === 'id' ? 'info' : 'warning'

/**
 * The Regla of a column: "Formato exacto", then the options or what the value can be, then
 * the other rules, each a bullet. A spec still on a free `note` shows it as it is.
 */
function RuleView({ spec }: { spec: ImportColumnSpec }) {
  const { rule, note } = spec
  if (!rule) {
    return note ? (
      <span className="font-medium text-accent-700">{note}</span>
    ) : (
      <span className="italic text-muted-foreground/70">Sin regla</span>
    )
  }
  return (
    <span className="flex flex-col gap-1.5 text-xs leading-snug">
      <span>
        <span className="font-semibold text-foreground">Formato exacto:</span>{' '}
        <span className="font-mono font-bold text-accent-700">{rule.format}</span>
      </span>
      {rule.values && rule.values.length > 0 && (
        <span className="text-accent-700 font-medium">
          <RuleList items={rule.values} />
        </span>
      )}
      {rule.rules && rule.rules.length > 0 && (
        <span className="text-foreground">
          <RuleList lead={<span className="font-semibold">Anotaciones:</span>} items={rule.rules} />
        </span>
      )}
    </span>
  )
}

/** The description, with what the column means for other modules in a card under it. */
function DescView({ spec }: { spec: ImportColumnSpec }) {
  return (
    <span className="flex flex-col gap-2">
      <span>{spec.desc}</span>
      {spec.context && spec.context.length > 0 && (
        <InfoCard items={spec.context} className="px-2.5 py-2" />
      )}
    </span>
  )
}

/**
 * Phones get one collapsible card per column instead of the wide table: closed
 * it shows the name, the asterisk and the data type; open, the description,
 * the rule and the example at full width, with no sideways scroll.
 */
function SpecCards({ specs }: { specs: readonly ImportColumnSpec[] }) {
  return (
    <ul className="md:hidden m-0 mt-2 mb-4 flex list-none flex-col gap-2 p-0 text-sm">
      {specs.map((spec) => (
        <SpecCard key={spec.col} spec={spec} />
      ))}
    </ul>
  )
}

/** One column card. It opens and closes by animating its height, never in a jump. */
function SpecCard({ spec }: { spec: ImportColumnSpec }) {
  const { col, required, type } = spec
  const [open, setOpen] = useState(false)
  return (
    <li className="rounded-xl border border-border bg-white">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-left"
      >
        <span className="font-semibold text-foreground">
          {col}
          {required ? <RequiredMark /> : <OptionalMark />}
        </span>
        <span className="flex items-center gap-2">
          <Badge tone={typeTone(type)} dot={false}>
            {DATA_TYPE_LABEL[type]}
          </Badge>
          <Icon
            name="chevron-down"
            size={16}
            className={cn(
              'text-muted-foreground transition-transform duration-300 ease-in-out',
              open && 'rotate-180',
            )}
          />
        </span>
      </button>
      <div
        className={cn(
          'grid transition-[grid-template-rows,opacity] duration-300 ease-in-out',
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
        )}
      >
        <div className="overflow-hidden" inert={!open}>
          <div className="flex flex-col gap-2.5 border-t border-muted px-3.5 py-3">
            <div className="m-0 text-muted-foreground">
              <DescView spec={spec} />
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                Regla
              </span>
              <RuleView spec={spec} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                Ejemplo
              </span>
              <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-foreground break-words">
                <ExampleView spec={spec} />
              </span>
            </div>
          </div>
        </div>
      </div>
    </li>
  )
}

/**
 * The "Ver especificaciones de columnas" block of every import modal: Columna
 * (with the red asterisk when required, its key is `RequiredLegend`), Tipo (the
 * data type), Descripción, Regla and Ejemplo. One component for every module, so they all
 * read the same; each module keeps its own list of `specs`.
 */
export function ImportSpecTable({
  specs,
  className,
}: {
  specs: readonly ImportColumnSpec[]
  className?: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className={className}>
      <TextAction
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        icon={
          <Icon
            name="chevron-right"
            size={14}
            className={cn('transition-transform duration-200', open && 'rotate-90')}
          />
        }
      >
        Ver especificaciones de columnas
      </TextAction>
      <div
        className={cn(
          'grid transition-[grid-template-rows] duration-200 ease-in-out',
          open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
        )}
      >
        <div className="overflow-hidden">
          <SpecCards specs={specs} />
          <div className="max-md:hidden mt-2 mb-4 border border-border rounded-xl overflow-hidden overflow-x-auto text-xs">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-muted border-b-2 border-border [&>th:not(:last-child)]:border-r [&>th]:border-border">
                  <th className={TH}>Columna</th>
                  <th className={TH}>Tipo</th>
                  <th className={TH}>Descripción</th>
                  <th className={TH}>Regla</th>
                  <th className={cn(TH, 'max-w-48')}>Ejemplo</th>
                </tr>
              </thead>
              <tbody>
                {specs.map((spec) => {
                  const { col, required, type } = spec
                  return (
                    <tr
                      key={col}
                      className={cn(
                        // Lines between rows and between columns, and every other row
                        // shaded, so a long rule reads against its own column.
                        'border-b border-border last:border-0 even:bg-muted/40',
                        '[&>td]:align-middle [&>td]:py-2.5 [&>td:not(:last-child)]:border-r [&>td]:border-border',
                      )}
                    >
                      <td className="px-3 py-2 font-semibold text-foreground whitespace-nowrap">
                        {col}
                        {required ? <RequiredMark /> : <OptionalMark />}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <Badge tone={typeTone(type)} dot={false}>
                          {DATA_TYPE_LABEL[type]}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">
                        <DescView spec={spec} />
                      </td>
                      <td className="px-3 py-2">
                        <RuleView spec={spec} />
                      </td>
                      <td className="px-3 py-2 font-mono text-foreground max-w-48 break-words">
                        <ExampleView spec={spec} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}
