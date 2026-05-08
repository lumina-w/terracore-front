import { useState, useEffect, useCallback, useRef } from 'react'
import { getAuthHeader } from '@/services/auth'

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

  const fetch_ = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/notifications/', {
        headers: getAuthHeader(),
      })
      if (!res.ok) return
      const data = await res.json()
      setNotifications(data.notifications)
      setUnreadCount(data.count)
    } catch {}
  }, [])

  const markRead = useCallback(async (ids?: string[]) => {
    try {
      await fetch('/api/v1/notifications/read/', {
        method: 'POST',
        headers: { ...getAuthHeader(), 'Content-Type': 'application/json' },
        body: JSON.stringify(ids ? { ids } : {}),
      })
      setNotifications(prev =>
        prev.map(n => (!ids || ids.includes(n.id) ? { ...n, read: true } : n))
      )
      setUnreadCount(0)
    } catch {}
  }, [])

  useEffect(() => {
    fetch_()
    intervalRef.current = setInterval(fetch_, 30_000)
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current)
    }
  }, [fetch_])

  return { notifications, unreadCount, refetch: fetch_, markRead }
}
