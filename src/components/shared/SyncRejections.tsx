import { ModalCloseButton } from '@/components/molecules/modal-close'
import { cn } from '@/lib/utils'
import { useState } from 'react'
import { COL_MIN_W } from '@/lib/tableWidths'
import { AlertTriangle, Check, CheckCheck } from 'lucide-react'
import type { SyncRejection } from '@/lib/db'
import { useSyncRejections } from '@/hooks/useSyncRejections'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/molecules/empty-state'
import { IconButton } from '@/components/ui/icon-button'
import { TextAction } from '@/components/ui/text-action'
import { useToast } from '@/hooks/useToast'

const MODEL_LABELS: Record<SyncRejection['model'], string> = {
  animals: 'Animales',
  supplies: 'Insumos',
  tools: 'Herramientas',
  tool_maintenances: 'Mantenimientos de herramientas',
  production_batches: 'Producción',
  vaccine_records: 'Salud animal',
  crops: 'Cultivos',
  facilities: 'Sedes',
  suppliers: 'Proveedores',
  purchases: 'Compras',
  losses: 'Pérdidas',
  workers: 'Trabajadores',
  sales: 'Ventas',
  expenses: 'Gastos',
  work_logs: 'Horas trabajadas',
  payments: 'Pagos',
  locations: 'Ubicaciones',
  batch_movements: 'Salidas de lotes',
  action: 'Acción',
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
      <EmptyState
        icon="bell-off"
        title="Sin cambios rechazados"
        description="Todo lo que guardaste sin conexión llegó al servidor."
      />
    )
  }

  return (
    <ul className="divide-y divide-muted">
      {rejections.map((r) => {
        const label = r.label ?? 'Registro sin nombre'
        return (
          <li key={r.id} className="flex flex-wrap items-start gap-x-3 gap-y-2 px-4 py-3">
            <div className={cn('flex-1', COL_MIN_W.name)}>
              <p className="text-2xs font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                {r.module ?? MODEL_LABELS[r.model] ?? r.model}
                {r.operation ? ` · ${OPERATION_LABELS[r.operation]}` : ''}
              </p>
              <p className="truncate text-sm font-medium text-foreground">{label}</p>
              <p className="text-sm text-destructive-900">{r.message}</p>
              <p className="text-xs text-muted-foreground">{when(r.rejected_at)}</p>
            </div>
            <Button
              variant="outline"
              size="sm"
              iconLeft={<Check size={14} />}
              onClick={() => onDismiss(r.id)}
              aria-label={`Descartar el aviso de ${label}`}
              className="shrink-0"
            >
              Descartar
            </Button>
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
  const showToast = useToast()
  const [open, setOpen] = useState(false)

  if (rejections.length === 0) return null

  const count = rejections.length
  const title = `${count} cambio${count !== 1 ? 's' : ''} rechazado${count !== 1 ? 's' : ''} al sincronizar`

  return (
    <div className="relative">
      <IconButton
        variant="ghost"
        onClick={() => setOpen((o) => !o)}
        aria-label={title}
        aria-expanded={open}
        title={title}
        className="relative text-destructive!"
      >
        <AlertTriangle size={18} strokeWidth={1.75} />
        <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-pill bg-destructive px-1 text-[9px] leading-none font-bold text-white">
          {count > 9 ? '9+' : count}
        </span>
      </IconButton>

      {open && (
        <>
          <div className="fixed inset-0 z-[290]" onClick={() => setOpen(false)} />
          <div
            role="dialog"
            aria-label="Cambios rechazados"
            className="fixed inset-x-4 top-16 z-[300] max-h-[70vh] overflow-y-auto animate-tc-fade-up rounded-xl border border-border bg-white shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[26rem]"
          >
            <div className="flex items-start justify-between gap-2 border-b border-border px-4 py-3">
              <div>
                <p className="text-md font-semibold text-foreground">Cambios rechazados</p>
                <p className="text-xs text-muted-foreground">
                  El servidor no aceptó estos cambios hechos sin conexión y se deshicieron en este
                  dispositivo. Si todavía los necesitas, hazlos de nuevo.
                </p>
              </div>
            </div>
            <SyncRejectionsList
              rejections={rejections}
              onDismiss={(id) => {
                dismiss(id)
                showToast('Aviso descartado')
              }}
            />
            <div className="flex justify-between border-t border-border bg-background px-4 py-2.5">
              <ModalCloseButton size="sm" onClick={() => setOpen(false)} />
              <TextAction
                icon={<CheckCheck size={14} />}
                onClick={() => {
                  dismissAll()
                  setOpen(false)
                  showToast('Avisos descartados')
                }}
              >
                Descartar todos
              </TextAction>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
