import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { TextAction } from '@/components/ui/text-action'
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Beef,
  Package,
  Wrench,
  TrendingUp,
  Stethoscope,
  FileUp,
  FileDown,
  Bell,
  Search,
  Check,
  Calendar,
  type LucideIcon,
} from 'lucide-react'
import { AppLayout } from '@/components/layout/AppLayout'
import { NotificationDetailModal } from '@/components/NotificationDetailModal'
import { fetchWithAuth } from '@/services/auth'
import { Pagination } from '@/components/shared/Pagination'
import type { AppNotification } from '@/hooks/useNotifications'
import { cn } from '@/lib/utils'
import { useModuleAccess } from '@/hooks/useModuleAccess'

// ── Priority ──────────────────────────────────────────────────────────────────

type Priority = 'critical' | 'operational' | 'info'

const PRIORITY_MAP: Record<string, Priority> = {
  // critical
  vacuna_vencida: 'critical',
  animal_enfermo: 'critical',
  vacuna_registro_deleted: 'critical',
  dosis_programada_deleted: 'critical',
  stock_low: 'critical',
  stock_critico: 'critical',
  movimiento_deleted: 'critical',
  insumo_deleted: 'critical',
  animal_deleted: 'critical',
  animal_critico_estado: 'critical',
  lote_deleted: 'critical',
  lote_cancelado: 'critical',
  herramienta_deleted: 'critical',
  herramienta_dañada: 'critical',
  trial_expired: 'critical',
  TRIAL_EXPIRED: 'critical',
  csv_import_rejected: 'critical',
  export_request_rejected: 'critical',
  usuario_permiso_eliminado: 'critical',
  sincronizacion_fallida: 'critical',
  // operational
  vacuna_hoy: 'operational',
  dosis_programada_created: 'operational',
  dosis_programada_updated: 'operational',
  vacuna_registro_updated: 'operational',
  movimiento_created: 'operational',
  insumo_created: 'operational',
  insumo_updated: 'operational',
  stock_bajo: 'operational',
  animal_created: 'operational',
  animal_updated_estado: 'operational',
  animal_sanitario_actualizado: 'operational',
  lote_created: 'operational',
  lote_updated: 'operational',
  lote_estado_cambio: 'operational',
  lote_completado: 'operational',
  herramienta_created: 'operational',
  herramienta_updated: 'operational',
  herramienta_mantenimiento: 'operational',
  trial_5_days: 'operational',
  TRIAL_5_DAYS: 'operational',
  csv_import_request: 'operational',
  csv_import_approved: 'operational',
  csv_import_started: 'operational',
  export_request_pending: 'operational',
  export_request_approved: 'operational',
  usuario_creado: 'operational',
  usuario_permiso_actualizado: 'operational',
  sincronizacion_iniciada: 'operational',
  // info
  dosis_completada: 'info',
  vacuna_registro_created: 'info',
  observaciones_actualizadas: 'info',
  movimiento_auditado: 'info',
  insumo_observaciones_actualizadas: 'info',
  animal_observaciones_actualizadas: 'info',
  animal_foto_actualizada: 'info',
  lote_observaciones_actualizadas: 'info',
  lote_foto_actualizada: 'info',
  herramienta_observaciones_actualizadas: 'info',
  trial_10_days: 'info',
  TRIAL_10_DAYS: 'info',
  plan_recommended: 'info',
  PLAN_RECOMMENDED: 'info',
  csv_export_completado: 'info',
  sincronizacion_completada: 'info',
  usuario_password_actualizado: 'info',
  reporte_generado: 'info',
}

function getPriority(type: string): Priority {
  return PRIORITY_MAP[type] ?? 'operational'
}

const PRIORITY_STYLE: Record<Priority, { bg: string; dot: string }> = {
  critical: { bg: 'bg-red-50/50', dot: 'bg-red-400' },
  operational: { bg: 'bg-orange-50/40', dot: 'bg-orange-400' },
  info: { bg: 'bg-muted/60', dot: 'bg-slate-400' },
}

// ── Constants ─────────────────────────────────────────────────────────────────

const MODULE_MAP: Record<string, string> = {
  animal_created: 'animales',
  animal_updated: 'animales',
  animal_deleted: 'animales',
  animal_updated_estado: 'animales',
  animal_critico_estado: 'animales',
  animal_enfermo: 'animales',
  animal_sanitario_actualizado: 'animales',
  animal_observaciones_actualizadas: 'animales',
  animal_foto_actualizada: 'animales',
  supply_created: 'insumos',
  supply_updated: 'insumos',
  supply_deleted: 'insumos',
  insumo_created: 'insumos',
  insumo_updated: 'insumos',
  insumo_deleted: 'insumos',
  movimiento_created: 'insumos',
  movimiento_deleted: 'insumos',
  movimiento_auditado: 'insumos',
  insumo_observaciones_actualizadas: 'insumos',
  stock_low: 'insumos',
  stock_critico: 'insumos',
  stock_bajo: 'insumos',
  tool_created: 'herramientas',
  tool_updated: 'herramientas',
  tool_deleted: 'herramientas',
  herramienta_created: 'herramientas',
  herramienta_updated: 'herramientas',
  herramienta_deleted: 'herramientas',
  herramienta_dañada: 'herramientas',
  herramienta_mantenimiento: 'herramientas',
  herramienta_observaciones_actualizadas: 'herramientas',
  batch_created: 'produccion',
  batch_updated: 'produccion',
  batch_deleted: 'produccion',
  lote_created: 'produccion',
  lote_updated: 'produccion',
  lote_deleted: 'produccion',
  lote_cancelado: 'produccion',
  lote_estado_cambio: 'produccion',
  lote_completado: 'produccion',
  lote_observaciones_actualizadas: 'produccion',
  lote_foto_actualizada: 'produccion',
  vaccine_created: 'salud',
  vaccine_updated: 'salud',
  vaccine_deleted: 'salud',
  vacuna_registro_created: 'salud',
  vacuna_registro_updated: 'salud',
  vacuna_registro_deleted: 'salud',
  vacuna_vencida: 'salud',
  vacuna_hoy: 'salud',
  dosis_programada_created: 'salud',
  dosis_programada_updated: 'salud',
  dosis_programada_deleted: 'salud',
  dosis_completada: 'salud',
  observaciones_actualizadas: 'salud',
  csv_import_request: 'importacion',
  csv_import_approved: 'importacion',
  csv_import_rejected: 'importacion',
  csv_import_started: 'importacion',
  csv_export_completado: 'exportacion',
  export_request_pending: 'exportacion',
  export_request_approved: 'exportacion',
  export_request_rejected: 'exportacion',
}

type ModuleStyle = { icon: LucideIcon; bg: string; color: string }

const MODULE_STYLE: Record<string, ModuleStyle> = {
  animales: {
    icon: Beef,
    bg: 'bg-emerald-100 dark:bg-emerald-500/20',
    color: 'text-emerald-500 dark:text-emerald-400',
  },
  insumos: {
    icon: Package,
    bg: 'bg-blue-100 dark:bg-blue-500/20',
    color: 'text-blue-500 dark:text-blue-400',
  },
  herramientas: {
    icon: Wrench,
    bg: 'bg-amber-100 dark:bg-amber-500/20',
    color: 'text-amber-500 dark:text-amber-400',
  },
  produccion: {
    icon: TrendingUp,
    bg: 'bg-violet-100 dark:bg-violet-500/20',
    color: 'text-violet-500 dark:text-violet-400',
  },
  salud: {
    icon: Stethoscope,
    bg: 'bg-rose-100 dark:bg-rose-500/20',
    color: 'text-rose-500 dark:text-rose-400',
  },
  importacion: {
    icon: FileUp,
    bg: 'bg-slate-100 dark:bg-slate-500/20',
    color: 'text-slate-500 dark:text-slate-400',
  },
  exportacion: {
    icon: FileDown,
    bg: 'bg-cyan-100 dark:bg-cyan-500/20',
    color: 'text-cyan-600 dark:text-cyan-400',
  },
}

const DEFAULT_MODULE_STYLE: ModuleStyle = {
  icon: Bell,
  bg: 'bg-muted',
  color: 'text-muted-foreground',
}

function getModuleStyle(type: string): ModuleStyle {
  const mod = MODULE_MAP[type]
  return MODULE_STYLE[mod] ?? DEFAULT_MODULE_STYLE
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleString('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

// ── Filter defs ───────────────────────────────────────────────────────────────

type PriorityFilter = 'all' | Priority

const PRIORITY_FILTERS: { key: PriorityFilter; label: string; activeClass: string }[] = [
  { key: 'all', label: 'Todas', activeClass: 'bg-primary-100 border-primary text-primary-800' },
  { key: 'critical', label: 'Críticas', activeClass: 'bg-red-100 border-red-300 text-red-700' },
  {
    key: 'operational',
    label: 'Operacionales',
    activeClass: 'bg-orange-100 border-orange-300 text-orange-700',
  },
  {
    key: 'info',
    label: 'Informativas',
    activeClass: 'bg-muted border-border text-muted-foreground',
  },
]

// ── Component ─────────────────────────────────────────────────────────────────

export function NotificationsPage() {
  const { tools: canAccessTools } = useModuleAccess()
  const hideHerramientas = !canAccessTools
  const [notifications, setNotifications] = useState<AppNotification[]>([])
  const [loading, setLoading] = useState(true)
  const [fetchError, setFetchError] = useState<string | null>(null)
  const [readFilter, setReadFilter] = useState<'all' | 'unread'>('all')
  const [priorityFilter, setPriority] = useState<PriorityFilter>('all')
  const [search, setSearch] = useState('')
  const [moduleFilter, setModule] = useState('all')
  const [dateFilter, setDate] = useState<{ from: string; to: string }>({ from: '', to: '' })
  const [actorFilter, setActor] = useState('all')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [selected, setSelected] = useState<AppNotification | null>(null)

  useEffect(() => {
    fetchWithAuth('/api/v1/notifications/?global=true')
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status))
        return r.json()
      })
      .then((d) => setNotifications(d.results ?? d.notifications ?? []))
      .catch((e: Error) => setFetchError(e.message === '403' ? 'sin_permiso' : 'error'))
      .finally(() => setLoading(false))
  }, [])

  const markAllRead = async () => {
    await fetchWithAuth('/api/v1/notifications/read/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    })
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
  }

  const markOneRead = (notif: AppNotification) => {
    if (notif.read) return
    fetchWithAuth(`/api/v1/notifications/${notif.id}/`, { method: 'PATCH' }).catch(() => {})
    setNotifications((prev) => prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n)))
  }

  const actors = useMemo(
    () => [...new Set(notifications.map((n) => n.actor).filter(Boolean))] as string[],
    [notifications],
  )

  const filtered = useMemo(() => {
    let r = readFilter === 'unread' ? notifications.filter((n) => !n.read) : [...notifications]
    if (priorityFilter !== 'all') r = r.filter((n) => getPriority(n.type) === priorityFilter)
    if (search.trim()) {
      const q = search.toLowerCase()
      r = r.filter((n) => n.message.toLowerCase().includes(q))
    }
    if (moduleFilter !== 'all') r = r.filter((n) => MODULE_MAP[n.type] === moduleFilter)
    if (actorFilter !== 'all') r = r.filter((n) => n.actor === actorFilter)
    if (dateFilter.from || dateFilter.to) {
      r = r.filter((n) => {
        const d = new Date(n.created_at)
        if (dateFilter.from && d < new Date(dateFilter.from)) return false
        if (dateFilter.to) {
          const to = new Date(dateFilter.to)
          to.setHours(23, 59, 59, 999)
          if (d > to) return false
        }
        return true
      })
    }
    return r
  }, [notifications, readFilter, priorityFilter, search, moduleFilter, actorFilter, dateFilter])

  useEffect(() => {
    setPage(1)
  }, [
    readFilter,
    priorityFilter,
    search,
    moduleFilter,
    actorFilter,
    dateFilter.from,
    dateFilter.to,
  ])

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize)

  const CHIP = (active: boolean, activeClass: string) =>
    cn(
      'px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer',
      active ? activeClass : 'bg-card border-border text-muted-foreground hover:border-border/80',
    )

  const GROUP_LABEL =
    'text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-1.5'

  return (
    <AppLayout activeNav="">
      <div className="p-4 md:p-6 lg:p-8 max-w-3xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">
              Historial de actividad
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Registro completo de notificaciones y movimientos en TerraCore.
            </p>
          </div>
          {notifications.some((n) => !n.read) && (
            <button
              onClick={markAllRead}
              className="text-sm text-primary font-medium hover:underline cursor-pointer"
            >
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
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-9 px-3 border border-border rounded-lg text-sm
                       focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring
                       bg-card text-foreground placeholder:text-muted-foreground
                       transition-[border-color,box-shadow] duration-[120ms]"
          />

          <div className="space-y-3">
            {/* Fila 1: Estado + Prioridad + Limpiar filtros */}
            <div className="flex flex-col sm:flex-row sm:items-end gap-3 sm:gap-6">
              <div className="shrink-0">
                <p className={GROUP_LABEL}>Estado</p>
                <div className="flex gap-2">
                  <button
                    onClick={() => setReadFilter('all')}
                    className={CHIP(
                      readFilter === 'all',
                      'bg-primary-100 border-primary text-primary-800',
                    )}
                  >
                    Todas
                  </button>
                  <button
                    onClick={() => setReadFilter('unread')}
                    className={CHIP(
                      readFilter === 'unread',
                      'bg-primary-100 border-primary text-primary-800',
                    )}
                  >
                    No leídas
                  </button>
                </div>
              </div>

              <div className="min-w-0">
                <p className={GROUP_LABEL}>Prioridad</p>
                <div className="flex gap-2">
                  {PRIORITY_FILTERS.map((f) => (
                    <button
                      key={f.key}
                      onClick={() => setPriority(f.key)}
                      className={CHIP(priorityFilter === f.key, f.activeClass)}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {(readFilter !== 'all' ||
                priorityFilter !== 'all' ||
                moduleFilter !== 'all' ||
                dateFilter.from ||
                dateFilter.to ||
                actorFilter !== 'all' ||
                search.trim()) && (
                <TextAction
                  className="sm:ml-auto pb-[7px]"
                  onClick={() => {
                    setReadFilter('all')
                    setPriority('all')
                    setModule('all')
                    setDate({ from: '', to: '' })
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
                    { value: 'all', label: 'Todos los módulos' },
                    { value: 'animales', label: 'Animales' },
                    { value: 'insumos', label: 'Insumos' },
                    ...(!hideHerramientas
                      ? [{ value: 'herramientas', label: 'Herramientas' }]
                      : []),
                    { value: 'produccion', label: 'Producción' },
                    { value: 'salud', label: 'Salud Animal' },
                    { value: 'importacion', label: 'Importación CSV' },
                    { value: 'exportacion', label: 'Exportación CSV' },
                  ]}
                />
                <DateRangeSelect value={dateFilter} onChange={setDate} />
                {actors.length > 0 && (
                  <FilterSelect
                    value={actorFilter}
                    onChange={setActor}
                    active={actorFilter !== 'all'}
                    options={[
                      { value: 'all', label: 'Todos los usuarios' },
                      ...actors.map((a) => ({ value: a, label: a })),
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
              {paginated.map((n) => {
                const pStyle = PRIORITY_STYLE[getPriority(n.type)]
                const mStyle = getModuleStyle(n.type)
                const ModIcon = mStyle.icon
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      setSelected(n)
                      markOneRead(n)
                    }}
                    className={cn(
                      'w-full flex items-start gap-3 px-5 py-4 text-left transition-colors cursor-pointer hover:bg-muted/50',
                      !n.read && pStyle.bg,
                    )}
                  >
                    <div
                      className={cn(
                        'shrink-0 mt-0.5 w-8 h-8 rounded-lg flex items-center justify-center',
                        mStyle.bg,
                      )}
                    >
                      <ModIcon size={15} strokeWidth={1.75} className={mStyle.color} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-foreground leading-snug">{n.message}</p>
                      <p className="text-xs text-muted-foreground mt-1">{fmtDate(n.created_at)}</p>
                    </div>
                    {!n.read && (
                      <span className={cn('w-2 h-2 rounded-full shrink-0 mt-2', pStyle.dot)} />
                    )}
                  </button>
                )
              })}
            </div>

            {/* Paginación */}
            <Pagination
              total={filtered.length}
              pageSize={pageSize}
              page={page}
              onPage={setPage}
              onPageSize={(s) => {
                setPageSize(s)
                setPage(1)
              }}
            />
          </>
        )}
      </div>

      {selected && (
        <NotificationDetailModal notification={selected} onClose={() => setSelected(null)} />
      )}
    </AppLayout>
  )
}

// ── DatePickerInput ───────────────────────────────────────────────────────────
const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
]
const DAY_NAMES_ES = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sa', 'Do']

function DatePickerInput({
  value,
  onChange,
  min,
  max,
}: {
  value: string
  onChange: (v: string) => void
  min?: string
  max?: string
}) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const parsed = value ? new Date(value + 'T12:00:00') : null
  const today = new Date()
  const minDate = min ? new Date(min + 'T12:00:00') : null
  const maxDate = max ? new Date(max + 'T12:00:00') : null
  const [viewYear, setVY] = useState(parsed?.getFullYear() ?? today.getFullYear())
  const [viewMonth, setVM] = useState(parsed?.getMonth() ?? today.getMonth())

  const openPicker = () => {
    setRect(triggerRef.current?.getBoundingClientRect() ?? null)
    if (parsed) {
      setVY(parsed.getFullYear())
      setVM(parsed.getMonth())
    }
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      const t = e.target as Element
      if (!t?.closest('[data-dp-drop]') && !t?.closest('[data-dp-trigger]')) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const canGoPrev = !minDate || new Date(viewYear, viewMonth - 1 + 1, 0) >= minDate
  const canGoNext = !maxDate || new Date(viewYear, viewMonth + 1, 1) <= maxDate
  const prevMonth = () => {
    if (!canGoPrev) return
    if (viewMonth === 0) {
      setVY((y) => y - 1)
      setVM(11)
    } else setVM((m) => m - 1)
  }
  const nextMonth = () => {
    if (!canGoNext) return
    if (viewMonth === 11) {
      setVY((y) => y + 1)
      setVM(0)
    } else setVM((m) => m + 1)
  }
  const firstDow = (new Date(viewYear, viewMonth, 1).getDay() + 6) % 7
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
  const cells: (number | null)[] = [
    ...Array(firstDow).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ]

  const selectDay = (day: number) => {
    const mm = String(viewMonth + 1).padStart(2, '0')
    const dd = String(day).padStart(2, '0')
    onChange(`${viewYear}-${mm}-${dd}`)
    setOpen(false)
  }

  const isSelected = (day: number) =>
    parsed?.getFullYear() === viewYear &&
    parsed?.getMonth() === viewMonth &&
    parsed?.getDate() === day
  const isTodayDay = (day: number) =>
    today.getFullYear() === viewYear && today.getMonth() === viewMonth && today.getDate() === day
  const isDisabled = (day: number) => {
    const d = new Date(viewYear, viewMonth, day)
    return (!!minDate && d < minDate) || (!!maxDate && d > maxDate)
  }
  const display = parsed
    ? `${String(parsed.getDate()).padStart(2, '0')}/${String(parsed.getMonth() + 1).padStart(2, '0')}/${parsed.getFullYear()}`
    : ''

  return (
    <div className="relative">
      <button
        type="button"
        ref={triggerRef}
        data-dp-trigger=""
        onClick={open ? () => setOpen(false) : openPicker}
        className={cn(
          'w-full h-[30px] px-2.5 border border-border rounded-md text-xs bg-card text-left flex items-center justify-between gap-2',
          'transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring cursor-pointer',
          open && 'border-primary ring-[3px] ring-ring',
        )}
      >
        <span className={display ? 'text-foreground' : 'text-muted-foreground'}>
          {display || 'DD/MM/AAAA'}
        </span>
        <Calendar size={12} className="text-muted-foreground shrink-0" />
      </button>
      {open &&
        rect &&
        createPortal(
          <div
            data-dp-drop=""
            style={{
              position: 'fixed',
              top: rect.bottom + 4,
              left: rect.left,
              width: 264,
              zIndex: 9999,
            }}
            className="bg-card border border-border rounded-lg shadow-xl overflow-hidden animate-tc-fade-up"
          >
            <div className="flex items-center justify-between px-3 py-2 border-b border-border">
              <button
                type="button"
                onClick={prevMonth}
                className={cn(
                  'p-1 rounded transition-colors',
                  canGoPrev
                    ? 'hover:bg-muted text-muted-foreground hover:text-foreground'
                    : 'text-muted-foreground/20 cursor-not-allowed',
                )}
              >
                <ChevronLeft size={16} />
              </button>
              <span className="text-sm font-semibold text-foreground select-none">
                {MONTH_NAMES_ES[viewMonth]} {viewYear}
              </span>
              <button
                type="button"
                onClick={nextMonth}
                className={cn(
                  'p-1 rounded transition-colors',
                  canGoNext
                    ? 'hover:bg-muted text-muted-foreground hover:text-foreground'
                    : 'text-muted-foreground/20 cursor-not-allowed',
                )}
              >
                <ChevronRight size={16} />
              </button>
            </div>
            <div className="grid grid-cols-7 px-2 pt-2 pb-0.5">
              {DAY_NAMES_ES.map((d) => (
                <div
                  key={d}
                  className="text-center text-[11px] font-semibold text-muted-foreground py-1 select-none"
                >
                  {d}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 px-2 pb-2 gap-y-0.5">
              {cells.map((day, i) =>
                day === null ? (
                  <div key={`e-${i}`} />
                ) : (
                  <button
                    key={day}
                    type="button"
                    disabled={isDisabled(day)}
                    onMouseDown={() => !isDisabled(day) && selectDay(day)}
                    className={cn(
                      'w-8 h-8 mx-auto rounded-full text-xs font-medium flex items-center justify-center transition-colors duration-[100ms] select-none',
                      isSelected(day) && 'bg-primary text-primary-foreground',
                      !isSelected(day) &&
                        isTodayDay(day) &&
                        'border border-primary text-primary font-semibold',
                      !isSelected(day) &&
                        !isTodayDay(day) &&
                        !isDisabled(day) &&
                        'text-foreground hover:bg-muted cursor-pointer',
                      isDisabled(day) && 'text-muted-foreground/30 cursor-not-allowed',
                    )}
                  >
                    {day}
                  </button>
                ),
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

function DateRangeSelect({
  value,
  onChange,
}: {
  value: { from: string; to: string }
  onChange: (v: { from: string; to: string }) => void
}) {
  const [open, setOpen] = useState(false)
  const dropRef = useRef<HTMLDivElement>(null)
  const active = !!(value.from || value.to)

  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      const t = e.target as Element
      if (dropRef.current && !dropRef.current.contains(t) && !t?.closest('[data-dp-drop]'))
        setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  const fmt = (iso: string) =>
    new Date(iso + 'T00:00:00').toLocaleDateString('es-CO', { day: '2-digit', month: 'short' })

  const label =
    !value.from && !value.to
      ? 'Cualquier fecha'
      : value.from && value.to
        ? `${fmt(value.from)} – ${fmt(value.to)}`
        : value.from
          ? `Desde ${fmt(value.from)}`
          : `Hasta ${fmt(value.to)}`

  const setPreset = (preset: 'today' | 'week' | 'month') => {
    const now = new Date()
    const toISO = (d: Date) => d.toISOString().slice(0, 10)
    const today = toISO(now)
    if (preset === 'today') {
      onChange({ from: today, to: today })
      setOpen(false)
      return
    }
    const from = new Date(now)
    if (preset === 'week') from.setDate(now.getDate() - 7)
    if (preset === 'month') from.setDate(now.getDate() - 30)
    onChange({ from: toISO(from), to: today })
    setOpen(false)
  }

  const todayISO = new Date().toISOString().slice(0, 10)
  const weekISO = (() => {
    const d = new Date()
    d.setDate(d.getDate() - 7)
    return d.toISOString().slice(0, 10)
  })()
  const monthISO = (() => {
    const d = new Date()
    d.setDate(d.getDate() - 30)
    return d.toISOString().slice(0, 10)
  })()
  const activePreset =
    value.from === todayISO && value.to === todayISO
      ? 'today'
      : value.from === weekISO && value.to === todayISO
        ? 'week'
        : value.from === monthISO && value.to === todayISO
          ? 'month'
          : null

  return (
    <div className="relative" ref={dropRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'h-[30px] pl-3 pr-7 rounded-full border text-xs font-semibold cursor-pointer whitespace-nowrap',
          'focus:outline-none transition-[border-color,box-shadow] duration-[120ms]',
          active || open
            ? 'bg-primary-100 border-primary text-primary-800'
            : 'bg-card border-border text-muted-foreground hover:border-border/80',
        )}
      >
        {label}
      </button>
      <ChevronDown
        size={11}
        className={cn(
          'pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 transition-transform duration-[120ms]',
          active || open ? 'rotate-180 text-primary-700' : 'text-muted-foreground',
        )}
      />

      {open && (
        <div className="absolute top-full left-0 mt-1.5 z-40 w-60 bg-card border border-border rounded-md shadow-lg overflow-hidden">
          <div className="p-3 flex flex-col gap-2.5">
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                Desde
              </label>
              <DatePickerInput
                value={value.from}
                max={value.to || undefined}
                onChange={(v) => onChange({ ...value, from: v })}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                Hasta
              </label>
              <DatePickerInput
                value={value.to}
                min={value.from || undefined}
                onChange={(v) => onChange({ ...value, to: v })}
              />
            </div>
          </div>
          <div className="border-t border-border p-2 flex gap-1.5 flex-wrap items-center">
            {(['today', 'week', 'month'] as const).map((p, i) => (
              <button
                key={p}
                type="button"
                onClick={() => setPreset(p)}
                className={cn(
                  'text-xs px-2.5 py-1 rounded-md cursor-pointer transition-colors duration-[100ms]',
                  activePreset === p
                    ? 'bg-primary-100 text-primary-800 font-semibold'
                    : 'bg-muted text-foreground hover:bg-muted/70',
                )}
              >
                {['Hoy', '7 días', '30 días'][i]}
              </button>
            ))}
            {active && (
              <button
                type="button"
                onClick={() => {
                  onChange({ from: '', to: '' })
                  setOpen(false)
                }}
                className="text-xs px-2 py-1 ml-auto text-muted-foreground hover:text-foreground cursor-pointer transition-colors duration-[100ms]"
              >
                Limpiar
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function FilterSelect({
  value,
  onChange,
  active,
  options,
}: {
  value: string
  onChange: (v: string) => void
  active: boolean
  options: { value: string; label: string }[]
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const dropRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (dropRef.current && !dropRef.current.contains(e.target as Node)) {
        setOpen(false)
        setSearch('')
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  const currentLabel = options.find((o) => o.value === value)?.label ?? options[0]?.label
  const filtered = options.filter(
    (o) => !search || o.label.toLowerCase().includes(search.toLowerCase()),
  )

  return (
    <div className="relative" ref={dropRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'h-[30px] pl-3 pr-7 rounded-full border text-xs font-semibold cursor-pointer',
          'focus:outline-none transition-[border-color,box-shadow] duration-[120ms]',
          active || open
            ? 'bg-primary-100 border-primary text-primary-800'
            : 'bg-card border-border text-muted-foreground hover:border-border/80',
        )}
      >
        {currentLabel}
      </button>
      <ChevronDown
        size={11}
        className={cn(
          'pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 transition-transform duration-[120ms]',
          active || open ? 'rotate-180 text-primary-700' : 'text-muted-foreground',
        )}
      />

      {open && (
        <div className="absolute top-full left-0 mt-1.5 z-40 w-52 bg-card border border-border rounded-md shadow-lg overflow-hidden">
          <div className="p-2 border-b border-border">
            <div className="relative">
              <Search
                size={12}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <input
                autoFocus
                type="text"
                placeholder="Buscar…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-[28px] pl-7 pr-2.5 rounded-md border border-border bg-muted/50 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring transition-[border-color,box-shadow] duration-[120ms]"
              />
            </div>
          </div>
          <div className="max-h-52 overflow-y-auto p-1.5 flex flex-col gap-0.5">
            {filtered.length === 0 ? (
              <p className="text-xs text-muted-foreground px-2.5 py-3 text-center">
                Sin resultados
              </p>
            ) : (
              filtered.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => {
                    onChange(o.value)
                    setOpen(false)
                    setSearch('')
                  }}
                  className={cn(
                    'flex items-center justify-between gap-2 w-full text-left px-2.5 py-1.5 rounded-md text-xs cursor-pointer transition-colors duration-[100ms]',
                    value === o.value
                      ? 'bg-primary-100 text-primary-800 font-semibold'
                      : 'text-foreground hover:bg-muted',
                  )}
                >
                  <span className="truncate">{o.label}</span>
                  {value === o.value && <Check size={12} className="shrink-0 text-primary-700" />}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
