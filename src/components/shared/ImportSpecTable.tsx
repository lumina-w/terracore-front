import { useState, type ReactNode } from 'react'
import { Badge } from '@/components/ui/badge'
import { Icon } from '@/components/ui/icon'
import { TextAction } from '@/components/ui/text-action'
import { cn } from '@/lib/utils'

/** The kind of value a column holds, shown in the "Tipo" column of the spec table. */
export type ImportDataType = 'text' | 'number' | 'date' | 'bool' | 'option'

export const DATA_TYPE_LABEL: Record<ImportDataType, string> = {
  text: 'Texto',
  number: 'Número',
  date: 'Fecha',
  bool: 'Sí/No',
  option: 'Opción',
}

export interface ImportColumnSpec {
  col: string
  /** Required: shown with the red asterisk of the form labels. Every column but Notas is. */
  required: boolean
  type: ImportDataType
  desc: string
  ex: string
  note?: ReactNode
}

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

/**
 * The "Ver especificaciones de columnas" block of every import modal: Columna
 * (with the red asterisk when required), Tipo (the data type), Descripción ·
 * Ejemplo and Regla / Restricción. One component for every module, so they all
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
                  <th className={TH}>
                    Columna <span className="text-accent font-bold">*</span> oblig.
                  </th>
                  <th className={TH}>Tipo</th>
                  <th className={TH}>Descripción · Ejemplo</th>
                  <th className={TH}>Regla / Restricción</th>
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
                      <Badge tone={type === 'text' ? 'info' : 'warning'} dot={false}>
                        {DATA_TYPE_LABEL[type]}
                      </Badge>
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {desc} · ej: <span className="font-mono text-foreground">{ex}</span>
                    </td>
                    <td className="px-3 py-2">
                      {note ? (
                        <span className="text-accent-700 font-medium">{note}</span>
                      ) : (
                        <span className="text-muted-foreground/50 italic">Sin restricciones</span>
                      )}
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
