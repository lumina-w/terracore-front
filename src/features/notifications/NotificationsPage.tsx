import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ListSkeleton } from '@/components/ui/skeleton'
import { COL_MIN_W } from '@/lib/tableWidths'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { TextAction } from '@/components/ui/text-action'
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Beef,
  Sprout,
  Building2,
  Users,
  Receipt,
  Building,
  Package,
  Wrench,
  Layers,
  Syringe,
  FileUp,
  FileDown,
  Bell,
  BellOff,
  Search,
  Check,
  CheckCheck,
  Calendar,
  Clock,
  FilterX,
  Settings,
  type LucideIcon,
} from 'lucide-react'
import { AppLayout } from '@/components/layout/AppLayout'
import { NotificationDetailModal } from '@/components/NotificationDetailModal'
import { fetchWithAuth } from '@/services/auth'
import { throwApiError } from '@/lib/apiError'
import { Pagination } from '@/components/shared/Pagination'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { Icon } from '@/components/ui/icon'
import { PageHeader } from '@/components/molecules/page-header'
import { SearchField } from '@/components/molecules/search-field'
import { Segment, Segmented } from '@/components/molecules/segmented'
import { EmptyState } from '@/components/molecules/empty-state'
import type { AppNotification } from '@/hooks/useNotifications'
import { cn } from '@/lib/utils'
import { useModuleAccess } from '@/hooks/useModuleAccess'
import { useActivityRefresh } from '@/hooks/useActivityRefresh'
import {
  getNotificationModule,
  getActivitySummary,
  getNotificationPriority,
  getNotificationText,
  PRIORITY_STYLE,
  type NotificationModule,
  type NotificationPriority,
} from '@/features/notifications/notificationTypes'

// ── Priority ──────────────────────────────────────────────────────────────────

type Priority = NotificationPriority

// ── Constants ─────────────────────────────────────────────────────────────────

type ModuleStyle = { icon: LucideIcon; label: string; bg: string; color: string }

const MODULE_STYLE: Record<NotificationModule, ModuleStyle> = {
  animales: {
    icon: Beef,
    label: 'Animales',
    bg: 'bg-warning-100',
    color: 'text-warning-foreground',
  },
  cultivos: {
    icon: Sprout,
    label: 'Cultivos',
    bg: 'bg-success-100',
    color: 'text-success-foreground',
  },
  insumos: { icon: Package, label: 'Insumos', bg: 'bg-info-100', color: 'text-info-foreground' },
  herramientas: {
    icon: Wrench,
    label: 'Herramientas',
    bg: 'bg-muted',
    color: 'text-muted-foreground',
  },
  produccion: {
    icon: Layers,
    label: 'Producción',
    bg: 'bg-success-100',
    color: 'text-success-foreground',
  },
  salud: { icon: Syringe, label: 'Salud Animal', bg: 'bg-primary-50', color: 'text-primary' },
  sedes: { icon: Building2, label: 'Sedes', bg: 'bg-primary-50', color: 'text-primary' },
  usuarios: { icon: Users, label: 'Usuarios', bg: 'bg-info-100', color: 'text-info-foreground' },
  finanzas: {
    icon: Receipt,
    label: 'Finanzas',
    bg: 'bg-success-100',
    color: 'text-success-foreground',
  },
  empresa: { icon: Building, label: 'Empresa', bg: 'bg-primary-50', color: 'text-primary' },
  importacion: {
    icon: FileUp,
    label: 'Importación CSV',
    bg: 'bg-info-100',
    color: 'text-info-foreground',
  },
  exportacion: {
    icon: FileDown,
    label: 'Exportación CSV',
    bg: 'bg-info-100',
    color: 'text-info-foreground',
  },
  suscripcion: { icon: Clock, label: 'Suscripción', bg: 'bg-orange-100', color: 'text-orange-700' },
}

const MODULE_ORDER = Object.keys(MODULE_STYLE) as NotificationModule[]

const DEFAULT_MODULE_STYLE: Omit<ModuleStyle, 'label'> = {
  icon: Bell,
  bg: 'bg-muted',
  color: 'text-muted-foreground',
}

function getModuleStyle(type: string): Omit<ModuleStyle, 'label'> {
  const mod = getNotificationModule(type)
  return mod ? MODULE_STYLE[mod] : DEFAULT_MODULE_STYLE
}

/** "Importación de 12 filas en Animales · " when the entry names no record. */
function summaryOf(n: AppNotification): string {
  const summary = getActivitySummary(n.type, n.metadata)
  return summary && !n.message?.includes(summary) ? `${summary} · ` : ''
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

type Group = 'today' | 'week' | 'older'

const GROUPS: { key: Group; label: string }[] = [
  { key: 'today', label: 'Hoy' },
  { key: 'week', label: 'Esta semana' },
  { key: 'older', label: 'Anteriores' },
]

function groupOf(iso: string): Group {
  const startOfToday = new Date()
  startOfToday.setHours(0, 0, 0, 0)
  const created = new Date(iso).getTime()
  if (created >= startOfToday.getTime()) return 'today'
  if (created >= startOfToday.getTime() - 6 * 86_400_000) return 'week'
  return 'older'
}

// ── Filter defs ───────────────────────────────────────────────────────────────

type PriorityFilter = 'all' | Priority

const PRIORITY_CARDS: { key: Priority; label: string; border: string }[] = [
  { key: 'critical', label: 'Críticas', border: 'border-red-400' },
  { key: 'operational', label: 'Operacionales', border: 'border-orange-400' },
  { key: 'info', label: 'Informativas', border: 'border-slate-400' },
]

// ── Component ─────────────────────────────────────────────────────────────────

export function NotificationsPage() {
  const navigate = useNavigate()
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
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'error' } | null>(null)

  // `?global=true` (admin) is the feed of the tenant with one row per event; any
  // other role gets its own entries. The author's own copy is in it too, already
  // read, so what you just did shows up here without being a new alert.
  const load = useCallback(() => {
    fetchWithAuth('/api/v1/notifications/?global=true')
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status))
        return r.json()
      })
      .then((d) => {
        setNotifications(d.results ?? d.notifications ?? [])
        setFetchError(null)
      })
      .catch((e: Error) => setFetchError(e.message === '403' ? 'sin_permiso' : 'error'))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    load()
  }, [load])

  // Reload after each action, when the connection returns (offline work syncs
  // then) and when the tab comes back, so nothing needs a manual refresh.
  useActivityRefresh(load)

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

  const showToast = (text: string, kind: 'ok' | 'error' = 'ok') => {
    setToast({ text, kind })
    setTimeout(() => setToast(null), 3000)
  }

  const deleteNotification = async (id: string) => {
    const prevList = notifications
    setNotifications((prev) => prev.filter((n) => n.id !== id))
    try {
      const res = await fetchWithAuth(`/api/v1/notifications/${id}/`, { method: 'DELETE' })
      if (!res.ok) await throwApiError(res)
      showToast('Notificación eliminada')
    } catch (err) {
      setNotifications(prevList)
      showToast(err instanceof Error ? err.message : 'No se pudo eliminar la notificación', 'error')
      throw err
    }
  }

  const actors = useMemo(
    () => [...new Set(notifications.map((n) => n.actor).filter(Boolean))] as string[],
    [notifications],
  )

  const priorityCounts = useMemo(() => {
    const counts: Record<Priority, number> = { critical: 0, operational: 0, info: 0 }
    for (const n of notifications) counts[getNotificationPriority(n.type)] += 1
    return counts
  }, [notifications])

  const filtered = useMemo(() => {
    let r = readFilter === 'unread' ? notifications.filter((n) => !n.read) : [...notifications]
    if (priorityFilter !== 'all')
      r = r.filter((n) => getNotificationPriority(n.type) === priorityFilter)
    if (search.trim()) {
      const q = search.toLowerCase()
      r = r.filter((n) => getNotificationText(n).toLowerCase().includes(q))
    }
    if (moduleFilter !== 'all') r = r.filter((n) => getNotificationModule(n.type) === moduleFilter)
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

  const hasActiveFilters =
    readFilter !== 'all' ||
    priorityFilter !== 'all' ||
    moduleFilter !== 'all' ||
    Boolean(dateFilter.from) ||
    Boolean(dateFilter.to) ||
    actorFilter !== 'all' ||
    Boolean(search.trim())

  return (
    <AppLayout activeNav="">
      <div className="mx-auto flex w-full max-w-[960px] flex-col gap-3.5 p-4 md:gap-5 md:p-6 lg:p-8">
        <PageHeader
          className="max-md:justify-end max-md:[&>div:first-child]:hidden"
          title="Notificaciones"
          subtitle="Alertas, solicitudes y actividad de tu equipo."
          actions={
            <>
              <Button
                variant="secondary"
                iconLeft={<Settings size={16} />}
                onClick={() => navigate('/actividad/preferencias')}
              >
                Preferencias
              </Button>
              {notifications.some((n) => !n.read) && (
                <Button
                  variant="secondary"
                  iconLeft={<CheckCheck size={16} />}
                  onClick={markAllRead}
                >
                  Marcar todas como leídas
                </Button>
              )}
            </>
          }
        />

        {/* Prioridad */}
        <div className="grid grid-cols-3 gap-2.5">
          {PRIORITY_CARDS.map((p) => {
            const active = priorityFilter === p.key
            return (
              <button
                key={p.key}
                type="button"
                aria-pressed={active}
                onClick={() => setPriority(active ? 'all' : p.key)}
                className={cn(
                  'flex cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-3 text-left transition-colors',
                  'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
                  active
                    ? cn(PRIORITY_STYLE[p.key].bg, p.border)
                    : 'border-border bg-white hover:bg-background',
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn('size-2.5 shrink-0 rounded-pill', PRIORITY_STYLE[p.key].dot)}
                />
                <span className="flex flex-col gap-0.5">
                  <strong className="text-lg text-foreground">{priorityCounts[p.key]}</strong>
                  <span className="text-xs text-muted-foreground">{p.label}</span>
                </span>
              </button>
            )
          })}
        </div>

        {/* Módulo */}
        <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
          <Chip
            active={moduleFilter === 'all'}
            aria-label="Todos los módulos"
            onClick={() => setModule('all')}
            className="h-[34px] shrink-0"
          >
            Todos
          </Chip>
          {MODULE_ORDER.filter((m) => !(hideHerramientas && m === 'herramientas')).map((m) => {
            const ModIcon = MODULE_STYLE[m].icon
            return (
              <Chip
                key={m}
                active={moduleFilter === m}
                onClick={() => setModule(m)}
                className="h-[34px] shrink-0 gap-1.5"
              >
                <ModIcon size={14} strokeWidth={1.75} aria-hidden="true" />
                {MODULE_STYLE[m].label}
              </Chip>
            )
          })}
        </div>

        {/* Búsqueda y otros filtros */}
        <div className="flex flex-wrap items-center gap-2">
          <SearchField
            className="w-full md:w-72 max-md:h-12 max-md:rounded-xl"
            placeholder="Buscar en notificaciones…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Segmented
            ariaLabel="Estado"
            value={readFilter}
            onValueChange={(v) => setReadFilter(v as 'all' | 'unread')}
            className="w-full md:w-52"
          >
            <Segment value="all">Todas</Segment>
            <Segment value="unread">No leídas</Segment>
          </Segmented>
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
          {hasActiveFilters && (
            <TextAction
              className="md:ml-auto"
              icon={<FilterX size={14} />}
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

        {/* Lista */}
        {loading ? (
          <ListSkeleton rows={5} label="Cargando notificaciones…" className="w-full" />
        ) : fetchError ? (
          <EmptyState
            icon={<BellOff size={22} strokeWidth={1.75} />}
            className="rounded-xl border border-border bg-white py-14 text-center"
          >
            <p className="text-base font-semibold text-foreground">
              {fetchError === 'sin_permiso' ? 'Sin acceso' : 'Error al cargar'}
            </p>
            <p>
              {fetchError === 'sin_permiso'
                ? 'Tu rol no tiene permisos para ver el historial global.'
                : 'No se pudo cargar el historial. Intenta de nuevo.'}
            </p>
          </EmptyState>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<BellOff size={22} strokeWidth={1.75} />}
            className="rounded-xl border border-border bg-white py-14 text-center"
          >
            <p className="text-base font-semibold text-foreground">Sin notificaciones</p>
            <p>Cuando haya actividad en TerraCore, aparecerá aquí.</p>
          </EmptyState>
        ) : (
          <>
            <section className="overflow-hidden rounded-xl border border-border bg-white">
              {GROUPS.map((g) => {
                const rows = paginated.filter((n) => groupOf(n.created_at) === g.key)
                if (rows.length === 0) return null
                return (
                  <div key={g.key}>
                    <div className="border-b border-border bg-background px-[18px] py-2.5 text-2xs font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                      {g.label}
                    </div>
                    {rows.map((n) => {
                      const pStyle = PRIORITY_STYLE[getNotificationPriority(n.type)]
                      const mStyle = getModuleStyle(n.type)
                      const ModIcon = mStyle.icon
                      const moduleKey = getNotificationModule(n.type)
                      return (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            setSelected(n)
                            markOneRead(n)
                          }}
                          className={cn(
                            'flex w-full cursor-pointer items-start gap-3 border-b border-muted px-[18px] py-3.5 text-left text-foreground transition-colors hover:bg-background',
                            !n.read && pStyle.bg,
                          )}
                        >
                          <span
                            className={cn(
                              'flex size-[38px] shrink-0 items-center justify-center rounded-[10px]',
                              mStyle.bg,
                              mStyle.color,
                            )}
                          >
                            <ModIcon size={18} strokeWidth={1.75} />
                          </span>
                          <span className={cn('flex flex-1 flex-col gap-[3px]', COL_MIN_W.name)}>
                            <span
                              className={cn(
                                'flex items-center gap-2 text-md leading-snug',
                                n.read ? 'font-semibold' : 'font-bold',
                              )}
                            >
                              {getNotificationText(n)}
                              {!n.read && (
                                <span
                                  aria-hidden="true"
                                  className={cn('size-2 shrink-0 rounded-pill', pStyle.dot)}
                                />
                              )}
                            </span>
                            <span className="text-xs text-placeholder">
                              {moduleKey ? `${MODULE_STYLE[moduleKey].label} · ` : ''}
                              {summaryOf(n)}
                              {fmtDate(n.created_at)}
                            </span>
                          </span>
                          {n.type === 'export_request_pending' && (
                            <span className="shrink-0 rounded-pill border border-accent-100 bg-accent-50 px-2 py-[3px] text-2xs font-semibold text-accent-700">
                              Requiere acción
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                )
              })}
            </section>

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
        <NotificationDetailModal
          notification={selected}
          onClose={() => setSelected(null)}
          onDelete={deleteNotification}
        />
      )}

      {toast && (
        <div className="pointer-events-none fixed top-4 right-4 z-[500] sm:top-6 sm:right-6">
          <div
            className={cn(
              'flex animate-tc-fade-up items-center gap-2.5 rounded-lg px-4 py-3 text-sm text-white shadow-lg',
              toast.kind === 'error' ? 'bg-destructive-900' : 'bg-primary-800',
            )}
          >
            <Icon name={toast.kind === 'error' ? 'triangle-alert' : 'check'} size={16} />
            {toast.text}
          </div>
        </div>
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
          'h-8 pl-3 pr-7 rounded-pill border text-sm font-medium cursor-pointer whitespace-nowrap',
          'focus:outline-none transition-[border-color,box-shadow] duration-[120ms]',
          active || open
            ? 'bg-primary-50 border-primary text-primary'
            : 'bg-white border-border text-foreground hover:bg-muted',
        )}
      >
        {label}
      </button>
      <ChevronDown
        size={11}
        className={cn(
          'pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 transition-transform duration-[120ms]',
          active || open ? 'rotate-180 text-primary' : 'text-muted-foreground',
        )}
      />

      {open && (
        <div className="absolute top-full left-0 mt-1.5 z-40 w-60 bg-white border border-border rounded-xl shadow-lg overflow-hidden">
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
          'h-8 pl-3 pr-7 rounded-pill border text-sm font-medium cursor-pointer',
          'focus:outline-none transition-[border-color,box-shadow] duration-[120ms]',
          active || open
            ? 'bg-primary-50 border-primary text-primary'
            : 'bg-white border-border text-foreground hover:bg-muted',
        )}
      >
        {currentLabel}
      </button>
      <ChevronDown
        size={11}
        className={cn(
          'pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 transition-transform duration-[120ms]',
          active || open ? 'rotate-180 text-primary' : 'text-muted-foreground',
        )}
      />

      {open && (
        <div className="absolute top-full left-0 mt-1.5 z-40 w-52 bg-white border border-border rounded-xl shadow-lg overflow-hidden">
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
