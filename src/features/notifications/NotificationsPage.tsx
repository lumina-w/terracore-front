import { useEffect, useMemo, useState } from 'react'
import { TextAction } from '@/components/ui/text-action'
import { ChevronLeft, ChevronRight, ChevronDown, Beef, Package, Wrench, TrendingUp, Stethoscope, FileUp, Bell, type LucideIcon } from 'lucide-react'
import { AppLayout } from '@/components/layout/AppLayout'
import { NotificationDetailModal } from '@/components/NotificationDetailModal'
import { fetchWithAuth } from '@/services/auth'
import type { AppNotification } from '@/hooks/useNotifications'
import { cn } from '@/lib/utils'

// ── Priority ──────────────────────────────────────────────────────────────────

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

// ── Constants ─────────────────────────────────────────────────────────────────

const PAGE_SIZES = [10, 25, 50] as const
type PageSize = typeof PAGE_SIZES[number]

const MODULE_MAP: Record<string, string> = {
  animal_created: 'animales', animal_updated: 'animales', animal_deleted: 'animales',
  animal_updated_estado: 'animales', animal_critico_estado: 'animales',
  animal_enfermo: 'animales', animal_sanitario_actualizado: 'animales',
  animal_observaciones_actualizadas: 'animales', animal_foto_actualizada: 'animales',
  supply_created: 'insumos', supply_updated: 'insumos', supply_deleted: 'insumos',
  insumo_created: 'insumos', insumo_updated: 'insumos', insumo_deleted: 'insumos',
  movimiento_created: 'insumos', movimiento_deleted: 'insumos', movimiento_auditado: 'insumos',
  insumo_observaciones_actualizadas: 'insumos',
  stock_low: 'insumos', stock_critico: 'insumos', stock_bajo: 'insumos',
  tool_created: 'herramientas', tool_updated: 'herramientas', tool_deleted: 'herramientas',
  herramienta_created: 'herramientas', herramienta_updated: 'herramientas',
  herramienta_deleted: 'herramientas', herramienta_dañada: 'herramientas',
  herramienta_mantenimiento: 'herramientas', herramienta_observaciones_actualizadas: 'herramientas',
  batch_created: 'produccion', batch_updated: 'produccion', batch_deleted: 'produccion',
  lote_created: 'produccion', lote_updated: 'produccion', lote_deleted: 'produccion',
  lote_cancelado: 'produccion', lote_estado_cambio: 'produccion', lote_completado: 'produccion',
  lote_observaciones_actualizadas: 'produccion', lote_foto_actualizada: 'produccion',
  vaccine_created: 'salud', vaccine_updated: 'salud', vaccine_deleted: 'salud',
  vacuna_registro_created: 'salud', vacuna_registro_updated: 'salud',
  vacuna_registro_deleted: 'salud', vacuna_vencida: 'salud', vacuna_hoy: 'salud',
  dosis_programada_created: 'salud', dosis_programada_updated: 'salud',
  dosis_programada_deleted: 'salud', dosis_completada: 'salud',
  observaciones_actualizadas: 'salud',
  csv_import_request: 'importacion', csv_import_approved: 'importacion',
  csv_import_rejected: 'importacion', csv_import_started: 'importacion',
  csv_export_completado: 'importacion',
}

type ModuleStyle = { icon: LucideIcon; bg: string; color: string }

const MODULE_STYLE: Record<string, ModuleStyle> = {
  animales:     { icon: Beef,        bg: 'bg-emerald-100 dark:bg-emerald-500/20', color: 'text-emerald-500 dark:text-emerald-400' },
  insumos:      { icon: Package,     bg: 'bg-blue-100 dark:bg-blue-500/20',       color: 'text-blue-500 dark:text-blue-400'       },
  herramientas: { icon: Wrench,      bg: 'bg-amber-100 dark:bg-amber-500/20',     color: 'text-amber-500 dark:text-amber-400'     },
  produccion:   { icon: TrendingUp,  bg: 'bg-violet-100 dark:bg-violet-500/20',   color: 'text-violet-500 dark:text-violet-400'   },
  salud:        { icon: Stethoscope, bg: 'bg-rose-100 dark:bg-rose-500/20',       color: 'text-rose-500 dark:text-rose-400'       },
  importacion:  { icon: FileUp,      bg: 'bg-slate-100 dark:bg-slate-500/20',     color: 'text-slate-500 dark:text-slate-400'     },
}

const DEFAULT_MODULE_STYLE: ModuleStyle = { icon: Bell, bg: 'bg-muted', color: 'text-muted-foreground' }

function getModuleStyle(type: string): ModuleStyle {
  const mod = MODULE_MAP[type]
  return MODULE_STYLE[mod] ?? DEFAULT_MODULE_STYLE
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleString('es-CO', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

// ── Filter defs ───────────────────────────────────────────────────────────────

type PriorityFilter = 'all' | Priority

const PRIORITY_FILTERS: { key: PriorityFilter; label: string; activeClass: string }[] = [
  { key: 'all',         label: 'Todas',         activeClass: 'bg-primary-100 border-primary text-primary-800' },
  { key: 'critical',    label: 'Críticas',      activeClass: 'bg-red-100 border-red-300 text-red-700' },
  { key: 'operational', label: 'Operacionales', activeClass: 'bg-orange-100 border-orange-300 text-orange-700' },
  { key: 'info',        label: 'Informativas',  activeClass: 'bg-muted border-border text-muted-foreground' },
]

// ── Component ─────────────────────────────────────────────────────────────────

export function NotificationsPage() {
  const [notifications, setNotifications] = useState<AppNotification[]>([])
  const [loading, setLoading]             = useState(true)
  const [fetchError, setFetchError]       = useState<string | null>(null)
  const [readFilter,     setReadFilter]   = useState<'all' | 'unread'>('all')
  const [priorityFilter, setPriority]     = useState<PriorityFilter>('all')
  const [search,         setSearch]       = useState('')
  const [moduleFilter,   setModule]       = useState('all')
  const [dateFilter,     setDate]         = useState('all')
  const [actorFilter,    setActor]        = useState('all')
  const [page,     setPage]              = useState(1)
  const [pageSize, setPageSize]          = useState<PageSize>(10)
  const [selected, setSelected]          = useState<AppNotification | null>(null)

  useEffect(() => {
    fetchWithAuth('/api/v1/notifications/?global=true')
      .then(r => {
        if (!r.ok) throw new Error(String(r.status))
        return r.json()
      })
      .then(d => setNotifications(d.notifications ?? []))
      .catch((e: Error) => setFetchError(e.message === '403' ? 'sin_permiso' : 'error'))
      .finally(() => setLoading(false))
  }, [])

  const markAllRead = async () => {
    await fetchWithAuth('/api/v1/notifications/read/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    })
    setNotifications(prev => prev.map(n => ({ ...n, read: true })))
  }

  const markOneRead = (notif: AppNotification) => {
    if (notif.read) return
    fetchWithAuth(`/api/v1/notifications/${notif.id}/marcar-leida/`, { method: 'PATCH' }).catch(() => {})
    setNotifications(prev => prev.map(n => n.id === notif.id ? { ...n, read: true } : n))
  }

  const actors = useMemo(() =>
    [...new Set(notifications.map(n => n.actor).filter(Boolean))] as string[],
  [notifications])

  const filtered = useMemo(() => {
    let r = readFilter === 'unread' ? notifications.filter(n => !n.read) : [...notifications]
    if (priorityFilter !== 'all') r = r.filter(n => getPriority(n.type) === priorityFilter)
    if (search.trim()) { const q = search.toLowerCase(); r = r.filter(n => n.message.toLowerCase().includes(q)) }
    if (moduleFilter !== 'all') r = r.filter(n => MODULE_MAP[n.type] === moduleFilter)
    if (actorFilter  !== 'all') r = r.filter(n => n.actor === actorFilter)
    if (dateFilter   !== 'all') {
      const now = new Date()
      r = r.filter(n => {
        const d = new Date(n.created_at)
        if (dateFilter === 'today') return d.toDateString() === now.toDateString()
        if (dateFilter === 'week')  { const w = new Date(now); w.setDate(now.getDate() - 7);  return d >= w }
        if (dateFilter === 'month') { const m = new Date(now); m.setDate(now.getDate() - 30); return d >= m }
        return true
      })
    }
    return r
  }, [notifications, readFilter, priorityFilter, search, moduleFilter, actorFilter, dateFilter])

  useEffect(() => {
    setPage(1)
  }, [readFilter, priorityFilter, search, moduleFilter, actorFilter, dateFilter, pageSize])

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const paginated  = filtered.slice((page - 1) * pageSize, page * pageSize)

  const CHIP = (active: boolean, activeClass: string) => cn(
    'px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer',
    active ? activeClass : 'bg-card border-border text-muted-foreground hover:border-border/80',
  )

  const SELECT_CLS =
    'h-[30px] px-2.5 rounded-full border border-border bg-card ' +
    'text-xs font-semibold text-muted-foreground cursor-pointer ' +
    'focus:outline-none focus:border-primary'

  const GROUP_LABEL = 'text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-1.5'

  return (
    <AppLayout activeNav="">
      <div className="p-4 md:p-6 lg:p-8 max-w-3xl mx-auto space-y-6">

        {/* Header */}
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Historial de actividad</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Registro completo de notificaciones y movimientos en TerraCore.</p>
          </div>
          {notifications.some(n => !n.read) && (
            <button onClick={markAllRead} className="text-sm text-primary font-medium hover:underline cursor-pointer">
              Marcar todas como leídas
            </button>
          )}
        </div>

        {/* Filtros */}
        <div className="space-y-4">
          <input
            type="text"
            placeholder="Buscar en notificaciones…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full h-9 px-3 border border-border rounded-lg text-sm
                       focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring
                       bg-card text-foreground placeholder:text-muted-foreground
                       transition-[border-color,box-shadow] duration-[120ms]"
          />

          <div className="space-y-3">
            {/* Fila 1: Estado + Prioridad + Limpiar filtros */}
            <div className="flex items-end gap-6">
              <div className="shrink-0">
                <p className={GROUP_LABEL}>Estado</p>
                <div className="flex gap-2">
                  <button onClick={() => setReadFilter('all')}
                    className={CHIP(readFilter === 'all', 'bg-primary-100 border-primary text-primary-800')}>
                    Todas
                  </button>
                  <button onClick={() => setReadFilter('unread')}
                    className={CHIP(readFilter === 'unread', 'bg-primary-100 border-primary text-primary-800')}>
                    No leídas
                  </button>
                </div>
              </div>

              <div className="min-w-0">
                <p className={GROUP_LABEL}>Prioridad</p>
                <div className="flex gap-2">
                  {PRIORITY_FILTERS.map(f => (
                    <button key={f.key} onClick={() => setPriority(f.key)}
                      className={CHIP(priorityFilter === f.key, f.activeClass)}>
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {(readFilter !== 'all' || priorityFilter !== 'all' || moduleFilter !== 'all' || dateFilter !== 'all' || actorFilter !== 'all' || search.trim()) && (
                <TextAction
                  className="ml-auto pb-[7px]"
                  onClick={() => {
                    setReadFilter('all')
                    setPriority('all')
                    setModule('all')
                    setDate('all')
                    setActor('all')
                    setSearch('')
                  }}
                >
                  Limpiar filtros
                </TextAction>
              )}
            </div>

            {/* Fila 2: Otros filtros (ancho completo) */}
            <div>
              <p className={GROUP_LABEL}>Otros filtros</p>
              <div className="flex flex-wrap gap-2">
                <FilterSelect
                  value={moduleFilter}
                  onChange={setModule}
                  active={moduleFilter !== 'all'}
                  options={[
                    { value: 'all',          label: 'Todos los módulos' },
                    { value: 'animales',     label: 'Animales' },
                    { value: 'insumos',      label: 'Insumos' },
                    { value: 'herramientas', label: 'Herramientas' },
                    { value: 'produccion',   label: 'Producción' },
                    { value: 'salud',        label: 'Salud Animal' },
                    { value: 'importacion',  label: 'Importación CSV' },
                  ]}
                />
                <FilterSelect
                  value={dateFilter}
                  onChange={setDate}
                  active={dateFilter !== 'all'}
                  options={[
                    { value: 'all',   label: 'Cualquier fecha' },
                    { value: 'today', label: 'Hoy' },
                    { value: 'week',  label: 'Últimos 7 días' },
                    { value: 'month', label: 'Últimos 30 días' },
                  ]}
                />
                {actors.length > 0 && (
                  <FilterSelect
                    value={actorFilter}
                    onChange={setActor}
                    active={actorFilter !== 'all'}
                    options={[
                      { value: 'all', label: 'Todos los operarios' },
                      ...actors.map(a => ({ value: a, label: a })),
                    ]}
                  />
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Lista */}
        {loading ? (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        ) : fetchError ? (
          <div className="py-16 text-center text-sm text-muted-foreground">
            <p className="font-semibold text-base text-foreground mb-1">
              {fetchError === 'sin_permiso' ? 'Sin acceso' : 'Error al cargar'}
            </p>
            <p>
              {fetchError === 'sin_permiso'
                ? 'Tu rol no tiene permisos para ver el historial global.'
                : 'No se pudo cargar el historial. Intenta de nuevo.'}
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center text-sm text-muted-foreground">
            <p className="font-semibold text-base text-foreground mb-1">Sin notificaciones</p>
            <p>Cuando haya actividad en TerraCore, aparecerá aquí.</p>
          </div>
        ) : (
          <>
            <div className="bg-card border border-border rounded-xl overflow-hidden divide-y divide-border">
              {paginated.map(n => {
                const pStyle = PRIORITY_STYLE[getPriority(n.type)]
                const mStyle = getModuleStyle(n.type)
                const ModIcon = mStyle.icon
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => { setSelected(n); markOneRead(n) }}
                    className={cn(
                      'w-full flex items-start gap-3 px-5 py-4 text-left transition-colors cursor-pointer hover:bg-muted/50',
                      !n.read && pStyle.bg,
                    )}
                  >
                    <div className={cn('shrink-0 mt-0.5 w-8 h-8 rounded-lg flex items-center justify-center', mStyle.bg)}>
                      <ModIcon size={15} strokeWidth={1.75} className={mStyle.color} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-foreground leading-snug">{n.message}</p>
                      <p className="text-xs text-muted-foreground mt-1">{fmtDate(n.created_at)}</p>
                    </div>
                    {!n.read && <span className={cn('w-2 h-2 rounded-full shrink-0 mt-2', pStyle.dot)} />}
                  </button>
                )
              })}
            </div>

            {/* Paginación */}
            <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
              <button
                type="button"
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page === 1}
                className={cn(
                  'flex items-center gap-1 h-8 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer',
                  'border-border text-muted-foreground hover:border-primary/50 hover:text-foreground',
                  'disabled:opacity-40 disabled:cursor-not-allowed',
                )}
              >
                <ChevronLeft size={14} />
                Anterior
              </button>

              <div className="flex items-center gap-3">
                <span className="text-xs text-muted-foreground">
                  Página {page} de {totalPages}
                  <span className="text-muted-foreground/60 ml-1">({filtered.length})</span>
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">Mostrar</span>
                  <select
                    value={pageSize}
                    onChange={e => setPageSize(Number(e.target.value) as PageSize)}
                    className={cn(SELECT_CLS, 'rounded-md')}
                  >
                    {PAGE_SIZES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className={cn(
                  'flex items-center gap-1 h-8 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer',
                  'border-border text-muted-foreground hover:border-primary/50 hover:text-foreground',
                  'disabled:opacity-40 disabled:cursor-not-allowed',
                )}
              >
                Siguiente
                <ChevronRight size={14} />
              </button>
            </div>
          </>
        )}
      </div>

      {selected && (
        <NotificationDetailModal
          notification={selected}
          onClose={() => setSelected(null)}
        />
      )}
    </AppLayout>
  )
}

function FilterSelect({
  value, onChange, active, options,
}: {
  value: string
  onChange: (v: string) => void
  active: boolean
  options: { value: string; label: string }[]
}) {
  return (
    <div className="relative">
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        className={cn(
          'appearance-none h-[30px] pl-3 pr-7 rounded-full border text-xs font-semibold cursor-pointer',
          'focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring',
          'transition-[border-color,background-color,color,box-shadow] duration-[120ms]',
          active
            ? 'bg-primary-100 border-primary text-primary-800'
            : 'bg-card border-border text-muted-foreground hover:border-border/80',
        )}
      >
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <ChevronDown
        size={11}
        className={cn(
          'pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2',
          active ? 'text-primary-700' : 'text-muted-foreground',
        )}
      />
    </div>
  )
}
