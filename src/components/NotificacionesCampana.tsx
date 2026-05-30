import { useState, useRef, useEffect } from 'react'
import { Bell, X, CheckCheck } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { fetchWithAuth } from '@/services/auth'
import { useNotifications, type AppNotification } from '@/hooks/useNotifications'
import { NotificationDetailModal } from './NotificationDetailModal'

type Priority = 'critical' | 'operational' | 'info'

const PRIORITY_MAP: Record<string, Priority> = {
  // critical
  vacuna_vencida: 'critical', animal_enfermo: 'critical',
  vacuna_registro_deleted: 'critical', dosis_programada_deleted: 'critical',
  stock_low: 'critical', stock_critico: 'critical',
  movimiento_deleted: 'critical', insumo_deleted: 'critical',
  animal_deleted: 'critical', animal_critico_estado: 'critical',
  lote_deleted: 'critical', lote_cancelado: 'critical',
  herramienta_deleted: 'critical', herramienta_dañada: 'critical',
  trial_expired: 'critical', TRIAL_EXPIRED: 'critical',
  csv_import_rejected: 'critical',
  usuario_permiso_eliminado: 'critical', sincronizacion_fallida: 'critical',
  // operational
  vacuna_hoy: 'operational',
  dosis_programada_created: 'operational', dosis_programada_updated: 'operational',
  vacuna_registro_updated: 'operational',
  movimiento_created: 'operational', insumo_created: 'operational',
  insumo_updated: 'operational', stock_bajo: 'operational',
  animal_created: 'operational', animal_updated_estado: 'operational',
  animal_sanitario_actualizado: 'operational',
  lote_created: 'operational', lote_updated: 'operational',
  lote_estado_cambio: 'operational', lote_completado: 'operational',
  herramienta_created: 'operational', herramienta_updated: 'operational',
  herramienta_mantenimiento: 'operational',
  trial_5_days: 'operational', TRIAL_5_DAYS: 'operational',
  csv_import_request: 'operational', csv_import_approved: 'operational',
  csv_import_started: 'operational',
  usuario_creado: 'operational', usuario_permiso_actualizado: 'operational',
  sincronizacion_iniciada: 'operational',
  // info
  dosis_completada: 'info', vacuna_registro_created: 'info',
  observaciones_actualizadas: 'info',
  movimiento_auditado: 'info', insumo_observaciones_actualizadas: 'info',
  animal_observaciones_actualizadas: 'info', animal_foto_actualizada: 'info',
  lote_observaciones_actualizadas: 'info', lote_foto_actualizada: 'info',
  herramienta_observaciones_actualizadas: 'info',
  trial_10_days: 'info', TRIAL_10_DAYS: 'info',
  plan_recommended: 'info', PLAN_RECOMMENDED: 'info',
  csv_export_completado: 'info', sincronizacion_completada: 'info',
  usuario_password_actualizado: 'info', reporte_generado: 'info',
}

function getPriority(type: string): Priority {
  return PRIORITY_MAP[type] ?? 'operational'
}

const PRIORITY_STYLE: Record<Priority, { bg: string; dot: string }> = {
  critical:    { bg: 'bg-red-50/50',    dot: 'bg-red-400'    },
  operational: { bg: 'bg-orange-50/40', dot: 'bg-orange-400' },
  info:        { bg: 'bg-muted/60',      dot: 'bg-slate-400'  },
}

function fmtAgo(iso: string) {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  if (diff < 1)    return 'ahora'
  if (diff < 60)   return `hace ${diff} min`
  if (diff < 1440) return `hace ${Math.floor(diff / 60)} h`
  return `hace ${Math.floor(diff / 1440)} d`
}

type PriorityFilter = 'all' | Priority

type FilterDef = {
  key: PriorityFilter
  label: string
  activeClass: string
}

const FILTERS: FilterDef[] = [
  { key: 'all',         label: 'Todas',         activeClass: 'bg-primary-100 border-primary text-primary-800' },
  { key: 'critical',    label: 'Críticas',      activeClass: 'bg-red-100 border-red-300 text-red-700' },
  { key: 'operational', label: 'Operacionales', activeClass: 'bg-orange-100 border-orange-300 text-orange-700' },
  { key: 'info',        label: 'Informativas',  activeClass: 'bg-muted border-border text-muted-foreground' },
]

export function NotificacionesCampana() {
  const { notifications, markRead } = useNotifications()
  const [open, setOpen]     = useState(false)
  const [filter, setFilter] = useState<PriorityFilter>('all')
  const [selected, setSelected] = useState<AppNotification | null>(null)
  const [myActors, setMyActors] = useState<Set<string>>(new Set())
  const navigate = useNavigate()
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    fetchWithAuth('/api/v1/auth/usuarios/perfil/')
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (!data) return
        const ids = new Set<string>()
        if (data.username)  ids.add(data.username)
        if (data.full_name) ids.add(data.full_name)
        setMyActors(ids)
      })
      .catch(() => {})
  }, [])

  const PRIORITY_ORDER: Record<Priority, number> = { critical: 0, operational: 1, info: 2 }
  const sorted = [...notifications]
    .filter(n => !n.actor || !myActors.has(n.actor))
    .sort((a, b) => {
      const pd = PRIORITY_ORDER[getPriority(a.type)] - PRIORITY_ORDER[getPriority(b.type)]
      if (pd !== 0) return pd
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    })

  const filteredUnreadCount = sorted.filter(n => !n.read).length

  const visible = filter === 'all'
    ? [...sorted].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    : sorted.filter(n => getPriority(n.type) === filter)

  const hasUnread = sorted.some(n => !n.read)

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
        {filteredUnreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1
                           rounded-full bg-red-500 text-white text-[10px] font-bold
                           flex items-center justify-center ring-2 ring-background leading-none">
            {filteredUnreadCount > 99 ? '99+' : filteredUnreadCount}
          </span>
        )}
      </button>

      {open && !selected && (
        <div className="fixed inset-0 z-[290] bg-black/20" onClick={() => setOpen(false)} />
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
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-base font-semibold text-foreground">Notificaciones</span>
            {filteredUnreadCount > 0 && (
              <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-red-500 text-white
                               text-[10px] font-bold flex items-center justify-center leading-none">
                {filteredUnreadCount}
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
          {FILTERS.map(f => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={cn(
                'px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap',
                'border transition-colors duration-[120ms] cursor-pointer inline-flex items-center gap-1',
                filter === f.key
                  ? f.activeClass
                  : 'bg-card border-border text-muted-foreground hover:border-border/80',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto">
          {visible.length === 0 ? (
            <div className="py-16 text-center text-sm text-muted-foreground">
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
            onClick={() => { setOpen(false); navigate('/activity') }}
            className="w-full text-xs text-center text-primary font-medium
                       hover:underline cursor-pointer transition-colors"
          >
            Ver todas las notificaciones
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
  const style = PRIORITY_STYLE[getPriority(n.type)]

  return (
    <div
      onClick={onClick}
      className={cn(
        'flex gap-3 px-5 py-3.5 border-b border-border last:border-0',
        'transition-colors duration-[120ms] cursor-pointer hover:bg-muted/30',
        !n.read && style.bg,
      )}
    >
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
