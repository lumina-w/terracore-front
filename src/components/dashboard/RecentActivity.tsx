import { useCallback, useEffect, useState } from 'react'
import { Icon } from '@/components/ui/icon'
import { fetchWithAuth } from '@/services/auth'
import { ScopeBadge } from '@/components/shared/ScopeBadge'
import { EmptyState } from '@/components/molecules/empty-state'
import { ListRow } from '@/components/molecules/list-row'
import { Notice } from '@/components/molecules/notice'
import { ListSkeleton } from '@/components/ui/skeleton'
import { relativeTime } from '@/lib/dates'
import { ListPlaceholder } from '@/components/molecules/chart-placeholders'
import { NotificationDetailModal } from '@/components/NotificationDetailModal'
import type { AppNotification } from '@/hooks/useNotifications'
import { wasSeen, type ActivityEntry } from './activitySeen'
import { useActivityRefresh } from '@/hooks/useActivityRefresh'
import { usePendingActivity } from '@/hooks/usePendingActivity'
import {
  announceNotificationsRead,
  getActivitySummary,
  getNotificationText,
  onNotificationsRead,
} from '@/features/notifications/notificationTypes'

/** "Importación de 12 filas en Animales · " for an entry that names no record. */
function activityDetail(n: AppNotification): string {
  const summary = getActivitySummary(n.type, n.metadata)
  // Only when the message does not already say it.
  return summary && !n.message?.includes(summary) ? `${summary} · ` : ''
}

export function RecentActivity({
  onHasDataChange,
}: { onHasDataChange?: (hasData: boolean) => void } = {}) {
  const pendingItems = usePendingActivity()
  const [items, setItems] = useState<ActivityEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  // The same detail the Notificaciones page opens; an entry still pending sync has none yet.
  const [detail, setDetail] = useState<AppNotification | null>(null)

  const load = useCallback(() => {
    // `Notification` (back/notifications/models.py) has no `facility` column,
    // and `metadata` (enriched per type in back/notifications/views.py) never
    // carries one either: an animal's entry has `ubicacion` (free text), not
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
        // A refused or failed answer is an error, not an empty feed.
        if (!res.ok) throw new Error(`notifications ${res.status}`)
        return res.json()
      })
      .then((data) => {
        const all: ActivityEntry[] = Array.isArray(data)
          ? data
          : Array.isArray(data?.notifications)
            ? data.notifications
            : []
        setItems(all.filter((n) => !wasSeen(n)))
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

  // Read from the bell or the Notificaciones page: reload so it leaves the card too.
  useEffect(() => onNotificationsRead(() => load()), [load])

  // Opening an entry marks it read and takes it off the card; the next one moves up.
  const open = (n: ActivityEntry) => {
    setDetail(n)
    setItems((prev) => prev.filter((x) => x.id !== n.id))
    if (n.read) return
    fetchWithAuth(`/api/v1/notifications/${n.id}/`, { method: 'PATCH' })
      .then((res) => {
        if (res.ok) announceNotificationsRead([n.id])
      })
      .catch(() => {
        /* the entry comes back on the next reload if the read did not save */
      })
  }

  // What was done on this device and has not synced yet is listed first, with a
  // pending mark: the server's feed cannot know about it until it syncs.
  const pendingRows = pendingItems.slice(0, 5)
  const hasData = items.length > 0 || pendingRows.length > 0

  useEffect(() => {
    onHasDataChange?.(hasData)
  }, [onHasDataChange, hasData])

  let body: React.ReactNode
  if (loading) {
    body = <ListSkeleton rows={5} label="Cargando actividad…" className="px-5" />
  } else if (error) {
    body = (
      <Notice tone="error" className="mx-5 my-3">
        Error al cargar actividad.
      </Notice>
    )
  } else if (!items.length && pendingRows.length === 0) {
    body = (
      <EmptyState
        icon="history"
        title="Sin actividad nueva"
        description="Aquí verás las últimas acciones que aún no has visto."
        illustration={<ListPlaceholder />}
        className="flex-1 justify-center"
      />
    )
  } else {
    body = (
      <div className="flex flex-col">
        {pendingRows.map((p) => (
          <ListRow
            key={p.id}
            data-testid="pending-activity"
            icon={<Icon name="cloud-upload" size={14} />}
            iconTone="warning"
            title={p.text}
            meta={
              <>
                <span className="font-semibold text-warning-foreground">Pendiente</span>
                {` · ${p.module} · ${relativeTime(p.created_at)}`}
              </>
            }
          />
        ))}
        {items.slice(0, Math.max(0, 5 - pendingRows.length)).map((n) => (
          <ListRow
            key={n.id}
            icon={<Icon name="clock" size={14} />}
            title={getNotificationText(n)}
            meta={`${activityDetail(n)}${relativeTime(n.created_at)}`}
            onClick={() => open(n)}
          />
        ))}
      </div>
    )
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex justify-end px-5 pt-3 pb-1">
        <ScopeBadge scoped={false} />
      </div>
      {body}
      {detail && <NotificationDetailModal notification={detail} onClose={() => setDetail(null)} />}
    </div>
  )
}
