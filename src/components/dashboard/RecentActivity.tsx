import { useCallback, useEffect, useState } from 'react'
import { Icon } from '@/components/ui/icon'
import { fetchWithAuth } from '@/services/auth'
import { ScopeBadge } from '@/components/shared/ScopeBadge'
import type { AppNotification } from '@/hooks/useNotifications'
import { useActivityRefresh } from '@/hooks/useActivityRefresh'
import { usePendingActivity } from '@/hooks/usePendingActivity'
import { getActivitySummary, getNotificationText } from '@/features/notifications/notificationTypes'

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const min = Math.floor(diff / 60000)
  if (min < 1) return 'Ahora mismo'
  if (min < 60) return `Hace ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `Hace ${h}h`
  const d = Math.floor(h / 24)
  return `Hace ${d}d`
}

/** "Importación de 12 filas en Animales · " for an entry that names no record. */
function activityDetail(n: AppNotification): string {
  const summary = getActivitySummary(n.type, n.metadata)
  // Only when the message does not already say it.
  return summary && !n.message?.includes(summary) ? `${summary} · ` : ''
}

function SkeletonRow() {
  return (
    <li className="flex items-start gap-3 py-2.5">
      <div className="size-7 shrink-0 animate-pulse rounded-full bg-muted" />
      <div className="flex-1 space-y-1.5 py-0.5">
        <div className="h-3 bg-muted animate-pulse rounded w-4/5" />
        <div className="h-2.5 bg-muted animate-pulse rounded w-1/3" />
      </div>
    </li>
  )
}

export function RecentActivity() {
  const pendingItems = usePendingActivity()
  const [items, setItems] = useState<AppNotification[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  const load = useCallback(() => {
    // `Notification` (back/notifications/models.py) has no `facility` column,
    // and `metadata` (enriched per type in back/notifications/views.py) never
    // carries one either — an animal's entry has `ubicacion` (free text), not
    // its facility FK, and batch/supply/tool entries carry none at all. There
    // is nothing here to scope by, so this widget always shows tenant-wide
    // activity regardless of the active facility; `<ScopeBadge scoped={false}>`
    // below says so instead of silently implying it follows the picker.
    //
    // `?global=true` is admin-only on the backend (Notificaciones task): a
    // non-admin gets it ignored and their own notifications instead. Both
    // branches of `NotificationListView.get` return the same
    // `{count, notifications}` shape, so this parsing works unchanged either
    // way.
    fetchWithAuth('/api/v1/notifications/?global=true')
      .then((res) => {
        if (!res.ok) return null
        return res.json()
      })
      .then((data) => {
        if (!data) return
        const all: AppNotification[] = Array.isArray(data)
          ? data
          : Array.isArray(data?.notifications)
            ? data.notifications
            : []
        setItems(all.slice(0, 5))
      })
      .then(() => setError(false))
      .catch(() => setError(true))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    load()
  }, [load])

  // The panel stays open while the user works: reload after each action, when
  // the connection returns (offline work syncs then) and when the tab returns.
  useActivityRefresh(load)

  // What was done on this device and has not synced yet is listed first, with a
  // pending mark: the server's feed cannot know about it until it syncs.
  const pendingRows = pendingItems.slice(0, 5)

  let body: React.ReactNode
  if (loading) {
    body = (
      <ul className="flex flex-col px-5 pb-3">
        {[...Array(5)].map((_, i) => (
          <SkeletonRow key={i} />
        ))}
      </ul>
    )
  } else if (error) {
    body = <div className="px-5 py-6 text-sm text-destructive-900">Error al cargar actividad.</div>
  } else if (!items.length && pendingRows.length === 0) {
    body = (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-8">
        <Icon name="clock" size={22} strokeWidth={1.5} className="text-muted-foreground/40" />
        <div className="flex flex-col gap-2.5 w-full max-w-50">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3" style={{ opacity: 1 - i * 0.18 }}>
              <div className="size-7 shrink-0 rounded-full bg-border/50" />
              <div className="flex-1 flex flex-col gap-1">
                <div className="h-2.5 rounded-full bg-border/60 w-4/5" />
                <div className="h-2 rounded-full bg-border/40 w-1/3" />
              </div>
            </div>
          ))}
        </div>
        <p className="text-xs text-center text-muted-foreground leading-relaxed max-w-45">
          Registro de las últimas acciones realizadas en la plataforma
        </p>
      </div>
    )
  } else {
    body = (
      <ul className="flex flex-col px-5 pb-3">
        {pendingRows.map((p) => (
          <li key={p.id} className="flex items-start gap-3 py-2.5" data-testid="pending-activity">
            <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-warning-100 text-warning-foreground">
              <Icon name="cloud-upload" size={14} />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <p className="text-sm font-medium text-foreground leading-snug">{p.text}</p>
              <p className="text-xs text-muted-foreground">
                <span className="font-semibold text-warning-foreground">Pendiente</span>
                {` · ${p.module} · ${relativeTime(p.created_at)}`}
              </p>
            </div>
          </li>
        ))}
        {items.slice(0, Math.max(0, 5 - pendingRows.length)).map((n) => (
          <li key={n.id} className="flex items-start gap-3 py-2.5">
            <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-primary">
              <Icon name="clock" size={14} />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <p className="text-sm font-medium text-foreground leading-snug">
                {getNotificationText(n)}
              </p>
              <p className="text-xs text-muted-foreground">
                {activityDetail(n)}
                {relativeTime(n.created_at)}
              </p>
            </div>
          </li>
        ))}
      </ul>
    )
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex justify-end px-5 pt-3 pb-1">
        <ScopeBadge scoped={false} />
      </div>
      {body}
    </div>
  )
}
