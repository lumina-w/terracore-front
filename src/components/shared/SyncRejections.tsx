import { useState } from 'react'
import { AlertTriangle, X } from 'lucide-react'
import type { SyncRejection } from '@/lib/db'
import { useSyncRejections } from '@/hooks/useSyncRejections'

const MODEL_LABELS: Record<SyncRejection['model'], string> = {
  animals: 'Animales',
  supplies: 'Insumos',
  tools: 'Herramientas',
  production_batches: 'Producción',
  vaccine_records: 'Salud animal',
}

const OPERATION_LABELS: Record<NonNullable<SyncRejection['operation']>, string> = {
  create: 'creación',
  update: 'edición',
  delete: 'eliminación',
}

const WHEN = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
})

function when(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : WHEN.format(date)
}

interface SyncRejectionsListProps {
  rejections: SyncRejection[]
  onDismiss: (id: string) => void
}

/**
 * The refused changes, one per record: module, record, what the server said
 * and a button that dismisses the notice (it changes no data).
 */
export function SyncRejectionsList({ rejections, onDismiss }: SyncRejectionsListProps) {
  if (rejections.length === 0) {
    return (
      <p className="px-4 py-6 text-center text-sm text-muted-foreground">
        No hay cambios rechazados.
      </p>
    )
  }

  return (
    <ul className="divide-y divide-border">
      {rejections.map((r) => {
        const label = r.label ?? 'Registro sin nombre'
        return (
          <li key={r.id} className="flex items-start gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {MODEL_LABELS[r.model] ?? r.model}
                {r.operation ? ` · ${OPERATION_LABELS[r.operation]}` : ''}
              </p>
              <p className="truncate text-sm font-medium text-foreground">{label}</p>
              <p className="text-sm text-red-700">{r.message}</p>
              <p className="text-xs text-muted-foreground">{when(r.rejected_at)}</p>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(r.id)}
              aria-label={`Descartar el aviso de ${label}`}
              className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
            >
              Descartar
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/**
 * Header button that only shows while there are refused changes, with their
 * count, and opens the list.
 */
export function SyncRejectionsButton() {
  const { rejections, dismiss, dismissAll } = useSyncRejections()
  const [open, setOpen] = useState(false)

  if (rejections.length === 0) return null

  const count = rejections.length
  const title = `${count} cambio${count !== 1 ? 's' : ''} rechazado${count !== 1 ? 's' : ''} al sincronizar`

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={title}
        aria-expanded={open}
        title={title}
        className="relative flex items-center justify-center w-9 h-9 rounded-md text-red-600 hover:bg-muted cursor-pointer"
      >
        <AlertTriangle size={18} strokeWidth={1.75} />
        <span className="absolute -top-1 -right-1 flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[9px] font-bold leading-none">
          {count > 9 ? '9+' : count}
        </span>
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-[290]" onClick={() => setOpen(false)} />
          <div
            role="dialog"
            aria-label="Cambios rechazados"
            className="fixed inset-x-4 top-16 z-[300] max-h-[70vh] overflow-y-auto rounded-lg border border-border bg-card shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[26rem]"
          >
            <div className="flex items-start justify-between gap-2 px-4 py-3 border-b border-border">
              <div>
                <p className="text-sm font-semibold text-foreground">Cambios rechazados</p>
                <p className="text-xs text-muted-foreground">
                  El servidor no aceptó estos cambios hechos sin conexión y se deshicieron en este
                  dispositivo. Si todavía los necesitas, hazlos de nuevo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Cerrar"
                className="shrink-0 w-7 h-7 rounded-md flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <SyncRejectionsList rejections={rejections} onDismiss={dismiss} />
            <div className="px-4 py-2 border-t border-border text-right">
              <button
                type="button"
                onClick={() => {
                  dismissAll()
                  setOpen(false)
                }}
                className="text-xs font-medium text-primary hover:underline cursor-pointer"
              >
                Descartar todos
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
