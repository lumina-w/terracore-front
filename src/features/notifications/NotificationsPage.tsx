import { useEffect, useMemo, useState } from 'react'
import { AppLayout } from '@/components/layout/AppLayout'
import { fetchWithAuth } from '@/services/auth'
import type { AppNotification } from '@/hooks/useNotifications'
import { cn } from '@/lib/utils'

const TYPE_ICON: Record<string, string> = {
  animal_created: '🐄', animal_updated: '🐄', animal_deleted: '🐄',
  supply_created: '📦', supply_updated: '📦', supply_deleted: '📦',
  tool_created:   '🔧', tool_updated:   '🔧', tool_deleted:   '🔧',
  batch_created:  '🌾', batch_updated:  '🌾', batch_deleted:  '🌾',
  vaccine_created:'💉', vaccine_updated:'💉', vaccine_deleted:'💉',
  stock_low:           '⚠️',
  csv_import_request:  '📥',
  csv_import_approved: '✅',
  csv_import_rejected: '❌',
}

const MODULE_MAP: Record<string, string> = {
  animal_created:  'animales', animal_updated:  'animales', animal_deleted:  'animales',
  supply_created:  'insumos',  supply_updated:  'insumos',  supply_deleted:  'insumos',
  stock_low:       'insumos',
  tool_created:    'herramientas', tool_updated: 'herramientas', tool_deleted: 'herramientas',
  batch_created:   'produccion',   batch_updated:'produccion',   batch_deleted:'produccion',
  vaccine_created: 'salud',        vaccine_updated:'salud',      vaccine_deleted:'salud',
  csv_import_request: 'importacion', csv_import_approved: 'importacion',
  csv_import_rejected: 'importacion',
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleString('es-CO', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

export function NotificationsPage() {
  const [notifications, setNotifications] = useState<AppNotification[]>([])
  const [loading, setLoading]             = useState(true)
  const [filter, setFilter]               = useState<'all' | 'unread'>('all')
  const [search,       setSearch]         = useState('')
  const [moduleFilter, setModule]         = useState('all')
  const [dateFilter,   setDate]           = useState('all')
  const [actorFilter,  setActor]          = useState('all')

  useEffect(() => {
    fetchWithAuth('/api/v1/notifications/?all=true')
      .then(r => r.json())
      .then(d => setNotifications(d.notifications ?? []))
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

  const actors = useMemo(() =>
    [...new Set(notifications.map(n => n.actor).filter(Boolean))] as string[],
  [notifications])

  const filtered = useMemo(() => {
    let result = filter === 'unread'
      ? notifications.filter(n => !n.read)
      : notifications

    if (search.trim()) {
      const q = search.toLowerCase()
      result = result.filter(n => n.message.toLowerCase().includes(q))
    }
    if (moduleFilter !== 'all') {
      result = result.filter(n => MODULE_MAP[n.type] === moduleFilter)
    }
    if (actorFilter !== 'all') {
      result = result.filter(n => n.actor === actorFilter)
    }
    if (dateFilter !== 'all') {
      const now = new Date()
      result = result.filter(n => {
        const d = new Date(n.created_at)
        if (dateFilter === 'today') {
          return d.toDateString() === now.toDateString()
        }
        if (dateFilter === 'week') {
          const week = new Date(now); week.setDate(now.getDate() - 7)
          return d >= week
        }
        if (dateFilter === 'month') {
          const month = new Date(now); month.setDate(now.getDate() - 30)
          return d >= month
        }
        return true
      })
    }
    return result
  }, [notifications, filter, search, moduleFilter, actorFilter, dateFilter])

  const SELECT_CLS =
    'h-[30px] px-2.5 rounded-full border border-border bg-card ' +
    'text-xs font-semibold text-muted-foreground cursor-pointer ' +
    'focus:outline-none focus:border-primary'

  return (
    <AppLayout activeNav="">
      <div className="p-4 md:p-6 lg:p-8 max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">
              Notificaciones
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Historial completo de actividad en TerraCore.
            </p>
          </div>
          {notifications.some(n => !n.read) && (
            <button
              onClick={markAllRead}
              className="text-sm text-primary font-medium hover:underline cursor-pointer"
            >
              Marcar todas como leídas
            </button>
          )}
        </div>

        {/* Filtros */}
        <div className="space-y-3">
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

          <div className="flex flex-wrap gap-2">
            {(['all', 'unread'] as const).map(f => (
              <button key={f} onClick={() => setFilter(f)}
                className={cn(
                  'px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer',
                  filter === f
                    ? 'bg-primary-100 border-primary text-primary-800'
                    : 'bg-card border-border text-muted-foreground hover:border-primary/50',
                )}>
                {f === 'all' ? 'Todas' : 'No leídas'}
              </button>
            ))}

            <select value={moduleFilter} onChange={e => setModule(e.target.value)} className={SELECT_CLS}>
              <option value="all">Todos los módulos</option>
              <option value="animales">Animales</option>
              <option value="insumos">Insumos</option>
              <option value="herramientas">Herramientas</option>
              <option value="produccion">Producción</option>
              <option value="salud">Salud Animal</option>
              <option value="importacion">Importación CSV</option>
            </select>

            <select value={dateFilter} onChange={e => setDate(e.target.value)} className={SELECT_CLS}>
              <option value="all">Cualquier fecha</option>
              <option value="today">Hoy</option>
              <option value="week">Últimos 7 días</option>
              <option value="month">Últimos 30 días</option>
            </select>

            {actors.length > 0 && (
              <select value={actorFilter} onChange={e => setActor(e.target.value)} className={SELECT_CLS}>
                <option value="all">Todos los operarios</option>
                {actors.map(a => <option key={a} value={a}>{a}</option>)}
              </select>
            )}
          </div>
        </div>

        {/* Lista */}
        {loading ? (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center text-sm text-muted-foreground">
            <p className="text-4xl mb-3">🔔</p>
            <p className="font-semibold text-base text-foreground mb-1">
              Sin notificaciones
            </p>
            <p>Cuando haya actividad en TerraCore, aparecerá aquí.</p>
          </div>
        ) : (
          <div className="bg-card border border-border rounded-xl overflow-hidden divide-y divide-border">
            {filtered.map(n => (
              <div
                key={n.id}
                className={cn(
                  'flex gap-4 px-5 py-4 transition-colors',
                  !n.read && 'bg-orange-50/40',
                )}
              >
                <span className="text-xl shrink-0 mt-0.5">
                  {TYPE_ICON[n.type] ?? '🔔'}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-foreground leading-snug">
                    {n.message}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {fmtDate(n.created_at)}
                  </p>
                </div>
                {!n.read && (
                  <span className="w-2 h-2 rounded-full bg-orange-500 shrink-0 mt-2" />
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </AppLayout>
  )
}
