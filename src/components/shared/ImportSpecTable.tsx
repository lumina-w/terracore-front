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

/**
 * The "Ver especificaciones de columnas" block of every import modal: Columna
 * (with the red asterisk when required, its key is `RequiredLegend`), Tipo (the
 * data type), Descripción, Regla / Restricción and Ejemplo. One component for every module, so they all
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
          <div className="mt-2 mb-4 border border-border rounded-xl overflow-hidden overflow-x-auto text-xs">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-background border-b border-border">
                  <th className={TH}>Columna</th>
                  <th className={TH}>Tipo</th>
                  <th className={TH}>Descripción</th>
                  <th className={TH}>Regla / Restricción</th>
                  <th className={TH}>Ejemplo</th>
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
                      <Badge
                        tone={type === 'text' || type === 'id' ? 'info' : 'warning'}
                        dot={false}
                      >
                        {DATA_TYPE_LABEL[type]}
                      </Badge>
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{desc}</td>
                    <td className="px-3 py-2">
                      {note ? (
                        <span className="text-accent-700 font-medium">{note}</span>
                      ) : (
                        <span className="text-muted-foreground/50 italic">Sin restricciones</span>
                      )}
                    </td>
                    <td className="px-3 py-2 font-mono text-foreground whitespace-nowrap">{ex}</td>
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
