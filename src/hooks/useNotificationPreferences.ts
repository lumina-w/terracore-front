import { useCallback, useEffect, useState } from 'react'
import { fetchWithAuth } from '@/services/auth'
import { throwApiError } from '@/lib/apiError'
import { wasQueued } from '@/lib/pendingActions'
import { useDataSynced } from './useDataSynced'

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
  categories: NotificationCategory[]
  _pending?: boolean
}

export type PreferenceChanges = Partial<
  Pick<NotificationPreferences, 'whatsapp_enabled' | 'whatsapp_categories'>
>

const URL = '/api/v1/notifications/preferences/'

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

  return { data, loading, saving, error, queued, save, reload: load }
}
