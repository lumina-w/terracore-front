import { useDataSynced } from '@/hooks/useDataSynced'
import { useState, useEffect, useCallback, useRef } from 'react'
import {
  announceNotificationsRead,
  onNotificationsRead,
} from '@/features/notifications/notificationTypes'
import { fetchWithAuth } from '@/services/auth'
import { throwApiError } from '@/lib/apiError'
import { useActivityRefresh } from '@/hooks/useActivityRefresh'

export type AppNotification = {
  id: string
  type: string
  titulo?: string
  message: string
  read: boolean
  created_at: string
  actor: string | null
  metadata: Record<string, unknown>
}

export function useNotifications() {
  const [notifications, setNotifications] = useState<AppNotification[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const fetch_ = useCallback(async () => {
    try {
      const res = await fetchWithAuth('/api/v1/notifications/recent/')
      if (!res.ok) return
      const data = await res.json()
      const notifs: AppNotification[] = Array.isArray(data)
        ? data
        : Array.isArray(data?.results)
          ? data.results
          : Array.isArray(data?.notifications)
            ? data.notifications
            : []
      setNotifications(notifs)
      setUnreadCount(
        typeof data?.unread_count === 'number'
          ? data.unread_count
          : notifs.filter((n) => !n.read).length,
      )
    } catch {
      /* notifications silently degraded on error */
    }
  }, [])

  const applyRead = useCallback((ids?: string[]) => {
    setNotifications((prev) => {
      const updated = prev.map((n) => (!ids || ids.includes(n.id) ? { ...n, read: true } : n))
      setUnreadCount(updated.filter((n) => !n.read).length)
      return updated
    })
  }, [])

  // A read made in another list on screen (the page, the other bell) shows here too.
  useEffect(() => onNotificationsRead(applyRead), [applyRead])

  const markRead = useCallback(
    async (ids?: string[]) => {
      try {
        if (ids && ids.length === 1) {
          await fetchWithAuth(`/api/v1/notifications/${ids[0]}/`, { method: 'PATCH' })
        } else {
          await fetchWithAuth('/api/v1/notifications/read/', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(ids ? { ids } : {}),
          })
        }
        applyRead(ids)
        announceNotificationsRead(ids)
      } catch {
        /* notifications silently degraded on error */
      }
    },
    [applyRead],
  )

  const deleteNotification = useCallback(
    async (id: string) => {
      const removed = notifications.find((n) => n.id === id)
      setNotifications((prev) => prev.filter((n) => n.id !== id))
      if (removed && !removed.read) {
        setUnreadCount((c) => Math.max(0, c - 1))
      }
      try {
        const res = await fetchWithAuth(`/api/v1/notifications/${id}/`, { method: 'DELETE' })
        if (!res.ok) await throwApiError(res)
      } catch (err) {
        // Rollback: bring the row (and its unread count) back before re-throwing.
        await fetch_()
        throw err
      }
    },
    [notifications, fetch_],
  )

  useEffect(() => {
    fetch_()
    intervalRef.current = setInterval(fetch_, 300_000)
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current)
    }
  }, [fetch_])

  // Your own actions arrive as (already read) entries too: load them after you
  // act, when the connection returns and when the tab comes back.
  useActivityRefresh(fetch_)
  useDataSynced(fetch_)

  return { notifications, unreadCount, refetch: fetch_, markRead, deleteNotification }
}
