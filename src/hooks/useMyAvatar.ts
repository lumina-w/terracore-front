import { useEffect, useState } from 'react'
import {
  AVATAR_CHANGED_EVENT,
  avatarToShow,
  flushLocalAvatar,
  readLocalAvatar,
  rememberServerAvatar,
  type LocalAvatar,
} from '@/lib/localAvatar'
import { sendAvatar } from '@/features/usuarios/usuariosService'

/**
 * The src to draw for the signed-in user's own photo: the copy kept on this device
 * (a pick still waiting to sync, or the last server photo seen) or the server url.
 * `serverUrl` is `undefined` while the profile has not loaded yet.
 *
 * It also sends a change left pending offline, on mount and whenever the
 * connection comes back.
 */
export function useMyAvatar(serverUrl: string | null | undefined): string | null {
  const [local, setLocal] = useState<LocalAvatar | undefined>(undefined)

  useEffect(() => {
    let alive = true
    const reload = () => {
      readLocalAvatar()
        .then((v) => alive && setLocal(v))
        .catch(() => {})
    }
    const flush = () => void flushLocalAvatar(sendAvatar).catch(() => {})
    reload()
    flush()
    window.addEventListener(AVATAR_CHANGED_EVENT, reload)
    window.addEventListener('online', flush)
    return () => {
      alive = false
      window.removeEventListener(AVATAR_CHANGED_EVENT, reload)
      window.removeEventListener('online', flush)
    }
  }, [])

  useEffect(() => {
    if (serverUrl === undefined || !navigator.onLine) return
    void rememberServerAvatar(serverUrl).catch(() => {})
  }, [serverUrl])

  const shown = avatarToShow(local, serverUrl)
  const blob = 'blob' in shown ? shown.blob : null
  const [blobUrl, setBlobUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!blob) {
      setBlobUrl(null)
      return
    }
    const url = URL.createObjectURL(blob)
    setBlobUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [blob])

  return blob ? blobUrl : 'url' in shown ? shown.url : null
}
