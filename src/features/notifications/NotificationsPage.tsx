import { useCallback, useEffect, useMemo, useState } from 'react'
import { ListSkeleton } from '@/components/ui/skeleton'
import { COL_MIN_W } from '@/lib/tableWidths'
import { useSearchParams } from 'react-router-dom'
import {
  Beef,
  Sprout,
  MapPin,
  Users,
  DollarSign,
  Building,
  Package,
  Wrench,
  TrendingUp,
  Stethoscope,
  CreditCard,
  FileUp,
  FileDown,
  Bell,
  CheckCheck,
  Settings,
  type LucideIcon,
} from 'lucide-react'
import { AppLayout } from '@/components/layout/AppLayout'
import { NotificationDetailModal } from '@/components/NotificationDetailModal'
import { fetchWithAuth } from '@/services/auth'
import { throwApiError } from '@/lib/apiError'
import { Pagination } from '@/components/shared/Pagination'
import { Button } from '@/components/ui/button'
import { CustomSelect } from '@/components/shared/form-fields'
import { FilterButton, type ColFilterVal, type RangeFilter } from '@/components/shared/SortableTh'
import { ClearFiltersButton } from '@/components/molecules/module-actions'
import { PageHeader } from '@/components/molecules/page-header'
import { SearchField } from '@/components/molecules/search-field'
import { Segment, Segmented } from '@/components/molecules/segmented'
import { EmptyState } from '@/components/molecules/empty-state'
import { SummaryCards } from '@/components/molecules/summary-cards'
import { KpiCard, KpiDistribution, KpiEmpty } from '@/components/molecules/kpi-card'
import { ChartTooltip } from '@/components/molecules/chart-tooltip'
import type { KpiStatus } from '@/components/molecules/kpiStatus'
import { Icon } from '@/components/ui/icon'
import type { AppNotification } from '@/hooks/useNotifications'
import { cn } from '@/lib/utils'
import { useModuleAccess } from '@/hooks/useModuleAccess'
import { useActivityRefresh } from '@/hooks/useActivityRefresh'
import { useUsuarios } from '@/hooks/useUsuarios'
import { todayInBogota } from '@/lib/dates'
import { NotificationPreferencesModal } from '@/features/notifications/NotificationPreferencesModal'
import {
  getNotificationModule,
  getActivitySummary,
  getNotificationPriority,
  getNotificationText,
  PRIORITY_STYLE,
  announceNotificationsRead,
  onNotificationsRead,
  type NotificationModule,
  type NotificationPriority,
} from '@/features/notifications/notificationTypes'
import { useToast } from '@/hooks/useToast'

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
    icon: TrendingUp,
    label: 'Producción',
    bg: 'bg-success-100',
    color: 'text-success-foreground',
  },
  salud: { icon: Stethoscope, label: 'Salud Animal', bg: 'bg-primary-50', color: 'text-primary' },
  usuarios: { icon: Users, label: 'Usuarios', bg: 'bg-info-100', color: 'text-info-foreground' },
  sedes: { icon: MapPin, label: 'Sedes', bg: 'bg-primary-50', color: 'text-primary' },
  finanzas: {
    icon: DollarSign,
    label: 'Finanzas',
    bg: 'bg-success-100',
    color: 'text-success-foreground',
  },
  suscripcion: {
    icon: CreditCard,
    label: 'Suscripción',
    bg: 'bg-orange-100',
    color: 'text-orange-700',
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
}

const MODULE_ORDER = Object.keys(MODULE_STYLE) as NotificationModule[]

const MODULE_ICON_NAME: Record<NotificationModule, string> = {
  animales: 'beef',
  cultivos: 'sprout',
  insumos: 'package',
  herramientas: 'wrench',
  produccion: 'trending-up',
  salud: 'stethoscope',
  usuarios: 'users',
  sedes: 'map-pin',
  finanzas: 'dollar-sign',
  suscripcion: 'credit-card',
  empresa: 'building',
  importacion: 'file-up',
  exportacion: 'file-down',
}

const moduleIcons: Record<string, string> = Object.fromEntries(
  MODULE_ORDER.map((m) => [MODULE_STYLE[m].label, MODULE_ICON_NAME[m]]),
)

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

const PRIORITY_CARDS: {
  key: Priority
  label: string
  icon: string
  status: 'alert' | 'warn' | 'info'
}[] = [
  { key: 'critical', label: 'Críticas', icon: 'octagon-alert', status: 'alert' },
  { key: 'operational', label: 'Operacionales', icon: 'clipboard-list', status: 'warn' },
  { key: 'info', label: 'Informativas', icon: 'info', status: 'info' },
]

const priorityStatus = (kind: 'alert' | 'warn' | 'info', count: number): KpiStatus =>
  kind === 'info' ? { kind } : { kind, count }

// ── Component ─────────────────────────────────────────────────────────────────

const ALL_MODULES = 'Todos los módulos'
const ALL_ACTORS = 'Todos los usuarios'
const NO_RANGE: RangeFilter = { min: '', max: '' }

export function NotificationsPage() {
  const [params, setParams] = useSearchParams()
  const showPrefs = params.get('preferencias') === '1'
  const setShowPrefs = (on: boolean) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p)
        if (on) next.set('preferencias', '1')
        else next.delete('preferencias')
        return next
      },
      { replace: true },
    )
  const { tools: canAccessTools } = useModuleAccess()
  const hideHerramientas = !canAccessTools
  const [notifications, setNotifications] = useState<AppNotification[]>([])
  const [loading, setLoading] = useState(true)
  const [fetchError, setFetchError] = useState<string | null>(null)
  const [readFilter, setReadFilter] = useState<'all' | 'unread'>('all')
  const [priorityFilter, setPriority] = useState<PriorityFilter>('all')
  const [search, setSearch] = useState('')
  const [moduleFilter, setModule] = useState('all')
  const [dateFilter, setDate] = useState<RangeFilter>(NO_RANGE)
  const [actorFilter, setActor] = useState('all')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [selected, setSelected] = useState<AppNotification | null>(null)
  const showToast = useToast()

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
    try {
      const res = await fetchWithAuth('/api/v1/notifications/read/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
      if (!res.ok) throw new Error('No se pudieron marcar las notificaciones como leídas')
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e), 'error')
      return
    }
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
    announceNotificationsRead()
    showToast('Todas las notificaciones quedaron como leídas')
  }

  const markOneRead = (notif: AppNotification) => {
    if (notif.read) return
    fetchWithAuth(`/api/v1/notifications/${notif.id}/`, { method: 'PATCH' }).catch(() => {})
    setNotifications((prev) => prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n)))
    // The bell's badge drops at once, without waiting for its next poll.
    announceNotificationsRead([notif.id])
  }

  // A read made from the bell shows here too.
  useEffect(
    () =>
      onNotificationsRead((ids) =>
        setNotifications((prev) =>
          prev.map((n) => (!ids || ids.includes(n.id) ? { ...n, read: true } : n)),
        ),
      ),
    [],
  )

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

  // Every member of the team, not only who already appears in the feed: an
  // admin working alone would otherwise find nobody else to filter by.
  const { usuarios } = useUsuarios()
  const actors = useMemo(
    () =>
      [
        ...new Set(
          [...usuarios.map((u) => u.nombre), ...notifications.map((n) => n.actor)].filter(
            (name): name is string => !!name && !!name.trim(),
          ),
        ),
      ].sort((a, b) => a.localeCompare(b, 'es')),
    [usuarios, notifications],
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
    if (dateFilter.min || dateFilter.max) {
      r = r.filter((n) => {
        const day = todayInBogota(new Date(n.created_at))
        if (dateFilter.min && day < dateFilter.min) return false
        if (dateFilter.max && day > dateFilter.max) return false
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
    dateFilter.min,
    dateFilter.max,
  ])

  const moduleOptions = MODULE_ORDER.filter((m) => !(hideHerramientas && m === 'herramientas'))

  const clearFilters = () => {
    setReadFilter('all')
    setPriority('all')
    setModule('all')
    setDate(NO_RANGE)
    setActor('all')
    setSearch('')
  }

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize)

  const unreadTotal = notifications.filter((n) => !n.read).length
  const hasOtherFilters =
    priorityFilter !== 'all' ||
    moduleFilter !== 'all' ||
    Boolean(dateFilter.min) ||
    Boolean(dateFilter.max) ||
    actorFilter !== 'all' ||
    Boolean(search.trim())
  const hasActiveFilters =
    readFilter !== 'all' ||
    priorityFilter !== 'all' ||
    moduleFilter !== 'all' ||
    Boolean(dateFilter.min) ||
    Boolean(dateFilter.max) ||
    actorFilter !== 'all' ||
    Boolean(search.trim())

  return (
    <AppLayout activeNav="">
      <div className="flex w-full flex-col gap-3.5 p-4 md:gap-5 md:p-6 lg:p-8">
        <PageHeader
          className="max-md:justify-end max-md:[&>div:first-child]:hidden"
          title="Centro de notificaciones"
          subtitle="Alertas críticas, avisos operacionales e informativos, y las solicitudes de tu equipo. Fíltralas por tipo o fecha y márcalas como leídas cuando las atiendas."
          actions={
            <>
              <ClearFiltersButton disabled={!hasActiveFilters} onClick={clearFilters} />
              <Button
                variant="secondary"
                disabled={!notifications.some((n) => !n.read)}
                iconLeft={<CheckCheck size={16} />}
                onClick={markAllRead}
              >
                Marcar todas como leídas
              </Button>
              <Button
                variant="primary"
                iconLeft={<Settings size={16} />}
                onClick={() => setShowPrefs(true)}
              >
                Preferencias
              </Button>
            </>
          }
        />

        <SummaryCards
          columns={3}
          tiles={PRIORITY_CARDS.map((p) => ({
            value: priorityCounts[p.key],
            label: p.label,
            tone: p.key === 'critical' ? 'error' : undefined,
          }))}
        >
          {(open) =>
            PRIORITY_CARDS.map((p) => {
              const active = priorityFilter === p.key
              const ofPriority = notifications.filter(
                (n) => getNotificationPriority(n.type) === p.key,
              )
              const unread = ofPriority.filter((n) => !n.read).length
              return (
                <KpiCard
                  key={p.key}
                  label={p.label}
                  icon={<Icon name={p.icon} size={20} />}
                  status={priorityStatus(p.status, unread)}
                  value={priorityCounts[p.key]}
                  sub={`${unread} sin leer`}
                  link={{
                    label: active ? 'Ver todas' : 'Filtrar',
                    icon: <Icon name={active ? 'filter-x' : 'filter'} size={14} />,
                    onClick: () => setPriority(active ? 'all' : p.key),
                  }}
                  className={cn(active && 'border-primary shadow-[0_0_0_3px_rgba(27,67,50,0.12)]')}
                >
                  <KpiDistribution
                    label={`${p.label} por módulo`}
                    open={open}
                    empty={
                      <KpiEmpty>Ninguna notificación {p.label.toLowerCase()} registrada</KpiEmpty>
                    }
                    items={MODULE_ORDER.map((m) => {
                      const Mi = MODULE_STYLE[m].icon
                      const moduleNotifications = ofPriority.filter(
                        (n) => getNotificationModule(n.type) === m,
                      )
                      return {
                        key: m,
                        label: MODULE_STYLE[m].label,
                        count: moduleNotifications.length,
                        chipClass: cn(MODULE_STYLE[m].bg, MODULE_STYLE[m].color),
                        icon: <Mi size={15} />,
                        tooltip: (
                          <ChartTooltip
                            title={`${p.label}: ${MODULE_STYLE[m].label}`}
                            rows={moduleNotifications.slice(0, 6).map((notification) => ({
                              label: getNotificationText(notification),
                              value: `${new Date(notification.created_at).toLocaleDateString('es-CO')} · ${notification.actor || 'Sistema'} · ${notification.read ? 'Leída' : 'Sin leer'}`,
                            }))}
                          />
                        ),
                      }
                    })}
                  />
                </KpiCard>
              )
            })
          }
        </SummaryCards>

        {/* Búsqueda y filtros */}
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-[1fr_auto_1fr] lg:items-center">
          <div className="lg:justify-self-start">
            <SearchField
              variant="toolbar"
              placeholder="Buscar en notificaciones…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="lg:justify-self-center">
            <Segmented
              ariaLabel="Estado"
              value={readFilter}
              onValueChange={(v) => setReadFilter(v as 'all' | 'unread')}
              className="w-full lg:w-52"
            >
              <Segment value="all">Todas</Segment>
              <Segment value="unread">No leídas ({unreadTotal})</Segment>
            </Segmented>
          </div>
          <div className="flex flex-wrap items-center gap-2 md:col-span-2 lg:col-span-1 lg:justify-end">
            <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-initial lg:w-52">
              <CustomSelect
                id="notif-filtro-modulo"
                ariaLabel="Módulo"
                value={
                  moduleFilter === 'all'
                    ? ALL_MODULES
                    : MODULE_STYLE[moduleFilter as NotificationModule].label
                }
                options={[ALL_MODULES, ...moduleOptions.map((m) => MODULE_STYLE[m].label)]}
                icons={moduleIcons}
                onChange={(v) =>
                  setModule(moduleOptions.find((m) => MODULE_STYLE[m].label === v) ?? 'all')
                }
              />
            </div>
            {actors.length > 0 && (
              <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-initial lg:w-52">
                <CustomSelect
                  id="notif-filtro-usuario"
                  ariaLabel="Usuario"
                  value={actorFilter === 'all' ? ALL_ACTORS : actorFilter}
                  options={[ALL_ACTORS, ...actors]}
                  onChange={(v) => setActor(v === ALL_ACTORS ? 'all' : v)}
                />
              </div>
            )}
            <FilterButton
              label="Fecha"
              kind="date"
              value={dateFilter}
              maxDate={todayInBogota()}
              onChange={(v: ColFilterVal) => setDate((v as RangeFilter | null) ?? NO_RANGE)}
            />
          </div>
        </div>

        {/* Lista */}
        {loading ? (
          <ListSkeleton rows={5} label="Cargando notificaciones…" className="w-full" />
        ) : fetchError ? (
          <div className="rounded-xl border border-border bg-white">
            <EmptyState
              icon="bell-off"
              title={fetchError === 'sin_permiso' ? 'Sin acceso' : 'Error al cargar'}
              description={
                fetchError === 'sin_permiso'
                  ? 'Tu rol no tiene permisos para ver el historial global.'
                  : 'No se pudo cargar el historial. Intenta de nuevo.'
              }
            />
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-xl border border-border bg-white">
            <EmptyState
              icon="bell"
              title={
                readFilter === 'unread' && !hasOtherFilters
                  ? 'No tienes notificaciones sin leer'
                  : 'Sin notificaciones'
              }
              description={
                readFilter === 'unread' && !hasOtherFilters
                  ? 'Ya leíste todas tus notificaciones.'
                  : hasActiveFilters
                    ? 'Ninguna notificación coincide con los filtros.'
                    : 'Cuando haya actividad en TerraCore, aparecerá aquí.'
              }
              filtered={hasActiveFilters && !(readFilter === 'unread' && !hasOtherFilters)}
            />
          </div>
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
                                n.read ? 'font-normal' : 'font-bold',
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

      {showPrefs && <NotificationPreferencesModal onClose={() => setShowPrefs(false)} />}
    </AppLayout>
  )
}
