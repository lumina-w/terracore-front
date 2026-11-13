import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Icon } from '@/components/ui/icon'
import { TextAction } from '@/components/ui/text-action'
import { cn } from '@/lib/utils'
import { DATA_TYPE_LABEL, type ImportColumnSpec } from './importSpec'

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

const typeTone = (type: ImportColumnSpec['type']) =>
  type === 'text' || type === 'id' ? 'info' : 'warning'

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
function SpecCard({ spec: { col, required, type, desc, ex, note } }: { spec: ImportColumnSpec }) {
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
          {required && <RequiredMark />}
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
            <p className="m-0 text-muted-foreground">{desc}</p>
            <div className="flex flex-col gap-1">
              <span className="text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                Regla
              </span>
              {note ? (
                <span className="font-medium text-accent-700">{note}</span>
              ) : (
                <span className="italic text-muted-foreground/70">Sin regla</span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                Ejemplo
              </span>
              <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-foreground break-words">
                {ex}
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
                <tr className="bg-background border-b border-border">
                  <th className={TH}>Columna</th>
                  <th className={TH}>Tipo</th>
                  <th className={TH}>Descripción</th>
                  <th className={TH}>Regla</th>
                  <th className={cn(TH, 'max-w-48')}>Ejemplo</th>
                </tr>
              </thead>
              <tbody>
                {specs.map(({ col, required, type, desc, ex, note }) => (
                  <tr key={col} className="border-b border-muted last:border-0">
                    <td className="px-3 py-2 font-semibold text-foreground whitespace-nowrap">
                      {col}
                      {required && <RequiredMark />}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <Badge tone={typeTone(type)} dot={false}>
                        {DATA_TYPE_LABEL[type]}
                      </Badge>
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{desc}</td>
                    <td className="px-3 py-2">
                      {note ? (
                        <span className="text-accent-700 font-medium">{note}</span>
                      ) : (
                        <span className="text-muted-foreground/50 italic">Sin regla</span>
                      )}
                    </td>
                    <td className="px-3 py-2 font-mono text-foreground max-w-48 break-words">
                      {ex}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}
