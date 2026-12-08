import { useCallback, useEffect, useState } from 'react'
import { fetchWithAuth } from '@/services/auth'
import { throwApiError } from '@/lib/apiError'
import { wasQueued } from '@/lib/pendingActions'
import { subscribeBrowserPush, unsubscribeBrowserPush } from '@/lib/webPush'
import { useDataSynced } from '@/hooks/useDataSynced'

export type NotificationCategory = { key: string; label: string }

/** Shape of `GET /api/v1/notifications/preferences/` (terracore-back). */
export type NotificationPreferences = {
  /** The server has WhatsApp configured; without it the switch is informative only. */
  whatsapp_available: boolean
  whatsapp_enabled: boolean
  whatsapp_categories: string[]
  whatsapp_consent_at: string | null
  /** Opt-in is current and the phone on file is the one that was authorised. */
  whatsapp_active: boolean
  /** `+57 ******4567`: the backend never sends the full number. */
  phone_masked: string
  phone_valid: boolean
  /** The server has VAPID keys configured for Web Push. */
  webpush_available?: boolean
  webpush_vapid_public_key?: string
  webpush_enabled?: boolean
  webpush_categories?: string[]
  webpush_subscriptions_count?: number
  webpush_active?: boolean
  categories: NotificationCategory[]
  _pending?: boolean
}

export type PreferenceChanges = Partial<
  Pick<
    NotificationPreferences,
    'whatsapp_enabled' | 'whatsapp_categories' | 'webpush_enabled' | 'webpush_categories'
  >
>

const URL = '/api/v1/notifications/preferences/'
const WEBPUSH_SUBSCRIBE_URL = '/api/v1/notifications/webpush/subscribe/'
const WEBPUSH_UNSUBSCRIBE_URL = '/api/v1/notifications/webpush/unsubscribe/'

export function useNotificationPreferences() {
  const [data, setData] = useState<NotificationPreferences | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** True when the last save is waiting for the connection. */
  const [queued, setQueued] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await fetchWithAuth(URL)
      if (!res.ok) await throwApiError(res)
      setData(await res.json())
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No pudimos cargar tus preferencias.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])
  useDataSynced(() => {
    setQueued(false)
    void load()
  })

  /** Saves a change. Throws an Error with the backend's Spanish message on refusal. */
  const save = useCallback(async (changes: PreferenceChanges) => {
    setSaving(true)
    try {
      const res = await fetchWithAuth(URL, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(changes),
      })
      if (!res.ok) await throwApiError(res)
      const body: NotificationPreferences = await res.json()
      setData((prev) => (prev ? { ...prev, ...body } : body))
      setQueued(wasQueued(res))
    } finally {
      setSaving(false)
    }
  }, [])

  /** Subscribes this device/browser to Web Push and saves the subscription on the server. */
  const enableWebPush = useCallback(async (vapidPublicKey: string) => {
    setSaving(true)
    try {
      const sub = await subscribeBrowserPush(vapidPublicKey)
      const res = await fetchWithAuth(WEBPUSH_SUBSCRIBE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sub),
      })
      if (!res.ok) await throwApiError(res)
      const body: NotificationPreferences = await res.json()
      setData((prev) => (prev ? { ...prev, ...body } : body))
      setQueued(wasQueued(res))
    } finally {
      setSaving(false)
    }
  }, [])

  /** Unsubscribes this device/browser from Web Push and removes it on the server. */
  const disableWebPush = useCallback(async () => {
    setSaving(true)
    try {
      const endpoint = await unsubscribeBrowserPush()
      const res = await fetchWithAuth(WEBPUSH_UNSUBSCRIBE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(endpoint ? { endpoint } : {}),
      })
      if (!res.ok) await throwApiError(res)
      const body: NotificationPreferences = await res.json()
      setData((prev) => (prev ? { ...prev, ...body } : body))
      setQueued(wasQueued(res))
    } finally {
      setSaving(false)
    }
  }, [])

  return {
    data,
    loading,
    saving,
    error,
    queued,
    save,
    enableWebPush,
    disableWebPush,
    reload: load,
  }
}
