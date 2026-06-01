import { useState, useEffect, useCallback, useRef } from 'react'
import { fetchWithAuth } from '@/services/auth'
import { useRole } from '@/hooks/useRole'

export type AppNotification = {
  id: string
  type: string
  message: string
  read: boolean
  created_at: string
  actor: string | null
  metadata: Record<string, unknown>
}

export function useNotifications() {
  const [notifications, setNotifications] = useState<AppNotification[]>([])
  const [unreadCount,   setUnreadCount]   = useState(0)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const { currentUserName } = useRole()

  const fetch_ = useCallback(async () => {
    try {
      const res = await fetchWithAuth('/api/v1/notifications/?global=true')
      if (!res.ok) return
      const data = await res.json()
      const all: AppNotification[] = Array.isArray(data)
        ? data
        : (Array.isArray(data?.results) ? data.results : (Array.isArray(data?.notifications) ? data.notifications : []))
      const notifs = currentUserName
        ? all.filter(n => n.actor !== currentUserName)
        : all
      setNotifications(notifs)
      setUnreadCount(typeof data?.unread_count === 'number'
        ? data.unread_count
        : notifs.filter(n => !n.read).length)
    } catch { /* notifications silently degraded on error */ }
  }, [currentUserName])

  const markRead = useCallback(async (ids?: string[]) => {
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
      setNotifications(prev => {
        const updated = prev.map(n => (!ids || ids.includes(n.id) ? { ...n, read: true } : n))
        setUnreadCount(updated.filter(n => !n.read).length)
        return updated
      })
    } catch { /* notifications silently degraded on error */ }
  }, [])

  useEffect(() => {
    fetch_()
    intervalRef.current = setInterval(fetch_, 300_000)
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current)
    }
  }, [fetch_])

  return { notifications, unreadCount, refetch: fetch_, markRead }
}
