import { useState, useRef } from 'react'
import { Bell, X, CheckCheck } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { useNotifications, type AppNotification } from '@/hooks/useNotifications'
import { NotificationDetailModal } from './NotificationDetailModal'

type Priority = 'critical' | 'operational' | 'info'

const PRIORITY_MAP: Record<string, Priority> = {
  // critical
  vacuna_vencida: 'critical', animal_enfermo: 'critical',
  stock_low: 'critical', stock_critico: 'critical',
  trial_expired: 'critical', TRIAL_EXPIRED: 'critical',
  csv_import_rejected: 'critical',
  // operational
  vacuna_hoy: 'operational',
  TRIAL_5_DAYS: 'operational', trial_5_days: 'operational',
  csv_import_request: 'operational', csv_import_approved: 'operational',
  // info
  dosis_completada: 'info',
  TRIAL_10_DAYS: 'info', trial_10_days: 'info',
  PLAN_RECOMMENDED: 'info', plan_recommended: 'info',
}

const TYPE_ICON: Record<string, string> = {
  animal_created: '🐄', animal_updated: '🐄', animal_deleted: '🐄',
  animal_enfermo: '🤒',
  supply_created: '📦', supply_updated: '📦', supply_deleted: '📦',
  tool_created: '🔧', tool_updated: '🔧', tool_deleted: '🔧',
  batch_created: '🌾', batch_updated: '🌾', batch_deleted: '🌾',
  vaccine_created: '💉', vaccine_updated: '💉', vaccine_deleted: '💉',
  vacuna_vencida: '⚠️', vacuna_hoy: '💉', dosis_completada: '✅',
  stock_low: '⚠️', stock_critico: '⚠️',
  csv_import_request: '📥', csv_import_approved: '✅', csv_import_rejected: '❌',
  TRIAL_10_DAYS: '⏰', trial_10_days: '⏰',
  TRIAL_5_DAYS: '⚠️', trial_5_days: '⚠️',
  TRIAL_EXPIRED: '❌', trial_expired: '❌',
  PLAN_RECOMMENDED: '💡', plan_recommended: '💡',
}

const PRIORITY_STYLE: Record<Priority, { bar: string; bg: string; dot: string }> = {
  critical:    { bar: 'bg-red-500',    bg: 'bg-red-50/50',    dot: 'bg-red-500' },
  operational: { bar: 'bg-orange-400', bg: 'bg-orange-50/40', dot: 'bg-orange-400' },
  info:        { bar: 'bg-slate-300',  bg: '',                dot: 'bg-slate-400' },
}

function getPriority(type: string): Priority {
  return PRIORITY_MAP[type] ?? 'operational'
}

function fmtAgo(iso: string) {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  if (diff < 1)    return 'ahora'
  if (diff < 60)   return `hace ${diff} min`
  if (diff < 1440) return `hace ${Math.floor(diff / 60)} h`
  return `hace ${Math.floor(diff / 1440)} d`
}

type PriorityFilter = 'all' | Priority

const FILTER_LABELS: Record<PriorityFilter, string> = {
  all:         'Todas',
  critical:    'Críticas',
  operational: 'Operacionales',
  info:        'Informativas',
}

export function NotificacionesCampana() {
  const { notifications, unreadCount, markRead } = useNotifications()
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState<PriorityFilter>('all')
  const [selected, setSelected] = useState<AppNotification | null>(null)
  const navigate = useNavigate()
  const panelRef = useRef<HTMLDivElement>(null)

  const PRIORITY_ORDER: Record<Priority, number> = { critical: 0, operational: 1, info: 2 }
  const sorted = [...notifications].sort((a, b) => {
    const pd = PRIORITY_ORDER[getPriority(a.type)] - PRIORITY_ORDER[getPriority(b.type)]
    if (pd !== 0) return pd
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  })
  const visible = filter === 'all'
    ? sorted
    : sorted.filter(n => getPriority(n.type) === filter)

  const hasUnread = notifications.some(n => !n.read)

  function handleItemClick(n: AppNotification) {
    if (!n.read) markRead([n.id])
    setSelected(n)
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="relative w-9 h-9 rounded-md inline-flex items-center justify-center
                   text-muted-foreground hover:bg-muted hover:text-foreground
                   transition-colors duration-[120ms] cursor-pointer"
        aria-label="Notificaciones"
      >
        <Bell size={18} strokeWidth={1.75} />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1
                           rounded-full bg-red-500 text-white text-[10px] font-bold
                           flex items-center justify-center ring-2 ring-background leading-none">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && !selected && (
        <div
          className="fixed inset-0 z-[290] bg-black/20"
          onClick={() => setOpen(false)}
        />
      )}

      <div
        ref={panelRef}
        className={cn(
          'fixed top-0 right-0 h-full w-[380px] max-w-[100vw] z-[300]',
          'bg-card border-l border-border shadow-2xl flex flex-col',
          'transition-transform duration-300 ease-in-out',
          open ? 'translate-x-0' : 'translate-x-full',
        )}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-base font-semibold text-foreground">Notificaciones</span>
            {unreadCount > 0 && (
              <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-red-500 text-white
                               text-[10px] font-bold flex items-center justify-center leading-none">
                {unreadCount}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {hasUnread && (
              <button
                onClick={() => markRead()}
                className="text-xs text-primary hover:underline cursor-pointer
                           flex items-center gap-1 transition-colors"
              >
                <CheckCheck size={13} />
                Limpiar todo
              </button>
            )}
            <button
              onClick={() => setOpen(false)}
              className="w-7 h-7 rounded-md flex items-center justify-center
                         text-muted-foreground hover:bg-muted hover:text-foreground
                         transition-colors cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Filter chips */}
        <div className="flex gap-1.5 px-4 py-2.5 border-b border-border shrink-0 overflow-x-auto">
          {(Object.keys(FILTER_LABELS) as PriorityFilter[]).map(f => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={cn(
                'px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap',
                'border transition-colors duration-[120ms] cursor-pointer',
                filter === f
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-card border-border text-muted-foreground hover:border-primary/50',
              )}
            >
              {FILTER_LABELS[f]}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto">
          {visible.length === 0 ? (
            <div className="py-16 text-center text-sm text-muted-foreground">
              <p className="text-3xl mb-3">🔔</p>
              <p className="font-semibold text-base text-foreground mb-1">
                {filter === 'all' ? 'Sin notificaciones' : 'Sin notificaciones en esta categoría'}
              </p>
              <p>{filter === 'all' ? 'Cuando haya actividad, aparecerá aquí.' : 'Prueba con otro filtro.'}</p>
            </div>
          ) : (
            visible.map(n => (
              <NotifItem
                key={n.id}
                n={n}
                onMarkRead={() => markRead([n.id])}
                onClick={() => handleItemClick(n)}
              />
            ))
          )}
        </div>

        <div className="px-5 py-3 border-t border-border bg-muted/40 shrink-0">
          <button
            onClick={() => { setOpen(false); navigate('/notifications') }}
            className="w-full text-xs text-center text-primary font-medium
                       hover:underline cursor-pointer transition-colors"
          >
            Ver todas las notificaciones →
          </button>
        </div>
      </div>

      {selected && (
        <NotificationDetailModal
          notification={selected}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  )
}

function NotifItem({
  n,
  onMarkRead,
  onClick,
}: {
  n: AppNotification
  onMarkRead: () => void
  onClick: () => void
}) {
  const priority = getPriority(n.type)
  const style = PRIORITY_STYLE[priority]

  return (
    <div
      onClick={onClick}
      className={cn(
        'relative flex gap-3 px-5 py-3.5 border-b border-border last:border-0',
        'transition-colors duration-[120ms] cursor-pointer hover:bg-muted/30',
        !n.read && style.bg,
      )}
    >
      {!n.read && (
        <div className={cn('absolute left-0 top-0 bottom-0 w-[3px] rounded-r-sm', style.bar)} />
      )}

      <span className="text-lg shrink-0 mt-0.5">
        {TYPE_ICON[n.type] ?? '🔔'}
      </span>

      <div className="flex-1 min-w-0">
        <p className="text-xs text-foreground leading-snug">{n.message}</p>
        <p className="text-[11px] text-muted-foreground mt-0.5">{fmtAgo(n.created_at)}</p>
      </div>

      {!n.read && (
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <span className={cn('w-2 h-2 rounded-full mt-1', style.dot)} />
          <button
            onClick={e => { e.stopPropagation(); onMarkRead() }}
            className="text-[10px] text-muted-foreground hover:text-primary
                       hover:underline cursor-pointer whitespace-nowrap transition-colors"
          >
            Marcar leída
          </button>
        </div>
      )}
    </div>
  )
}
