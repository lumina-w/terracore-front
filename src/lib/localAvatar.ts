/**
 * The signed-in user's profile photo, kept on this device so it can be changed
 * without a connection and still shows when there is none.
 *
 * One record per browser: the last photo seen or picked (`blob`), the server url
 * it matches (`serverUrl`) and a change still waiting to reach the server
 * (`pending`). A pick or a removal is saved here first, then sent; when the send
 * fails for lack of connection it stays pending and goes out on the next
 * `online` event or app start. It lives in its own IndexedDB database because a
 * Blob does not belong in the synced tables, and `clearLocalAvatar` wipes it on
 * sign-out with the rest of the offline data.
 */

export type AvatarPending = 'upload' | 'delete' | null

export interface LocalAvatar {
  blob: Blob | null
  serverUrl: string | null
  pending: AvatarPending
}

const DB_NAME = 'terracore_avatar'
const STORE = 'avatar'
const KEY = 'me'
export const AVATAR_CHANGED_EVENT = 'tc:avatar-local'

let memory: LocalAvatar | undefined

function openDb(): Promise<IDBDatabase> | null {
  if (typeof indexedDB === 'undefined') return null
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest,
): Promise<T | undefined> {
  const opening = openDb()
  if (!opening) return undefined
  const conn = await opening
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = run(conn.transaction(STORE, mode).objectStore(STORE))
      req.onsuccess = () => resolve(req.result as T)
      req.onerror = () => reject(req.error)
    })
  } finally {
    conn.close()
  }
}

export async function readLocalAvatar(): Promise<LocalAvatar | undefined> {
  if (typeof indexedDB === 'undefined') return memory
  return withStore<LocalAvatar | undefined>('readonly', (s) => s.get(KEY))
}

async function writeLocalAvatar(value: LocalAvatar | undefined): Promise<void> {
  if (typeof indexedDB === 'undefined') {
    memory = value
  } else {
    await withStore('readwrite', (s) => (value ? s.put(value, KEY) : s.delete(KEY)))
  }
  window.dispatchEvent(new CustomEvent(AVATAR_CHANGED_EVENT))
}

export function clearLocalAvatar(): Promise<void> {
  return writeLocalAvatar(undefined)
}

/** Sends the photo change; answers the server's new url, or throws. */
export type AvatarSender = (blob: Blob | null) => Promise<string | null>

const isNetworkError = (e: unknown) => e instanceof TypeError

let flushing: Promise<void> | null = null

/**
 * Sends the pending change, if any. A network failure keeps it pending; a refusal
 * from the server drops it (the server photo stands) and is rethrown.
 */
export function flushLocalAvatar(send: AvatarSender): Promise<void> {
  flushing ??= (async () => {
    try {
      const local = await readLocalAvatar()
      if (!local?.pending) return
      const sent = local.pending
      const sentBlob = local.blob
      let serverUrl: string | null
      try {
        serverUrl = await send(sent === 'upload' ? sentBlob : null)
      } catch (e) {
        if (isNetworkError(e)) return
        await writeLocalAvatar({ blob: null, serverUrl: null, pending: null })
        throw e
      }
      // A newer pick made while this one was in flight stays pending.
      const now = await readLocalAvatar()
      if (now && (now.pending !== sent || now.blob !== sentBlob)) {
        await writeLocalAvatar({ ...now, serverUrl })
        return
      }
      await writeLocalAvatar({
        blob: sent === 'upload' ? sentBlob : null,
        serverUrl,
        pending: null,
      })
    } finally {
      flushing = null
    }
  })()
  return flushing
}

/** Saves a picked photo on this device, then tries to send it. */
export async function saveLocalAvatar(blob: Blob, send: AvatarSender): Promise<void> {
  const prev = await readLocalAvatar()
  await writeLocalAvatar({ blob, serverUrl: prev?.serverUrl ?? null, pending: 'upload' })
  await flushLocalAvatar(send)
}

/** Removes the photo on this device, then tries to tell the server. */
export async function removeLocalAvatar(send: AvatarSender): Promise<void> {
  const prev = await readLocalAvatar()
  await writeLocalAvatar({ blob: null, serverUrl: prev?.serverUrl ?? null, pending: 'delete' })
  await flushLocalAvatar(send)
}

/**
 * Keeps a copy of the server's photo (`/media/...`) so it still shows offline.
 * A pending local change wins over whatever the server says until it is sent.
 */
export async function rememberServerAvatar(
  serverUrl: string | null,
  fetchImage: (url: string) => Promise<Blob | null> = defaultFetchImage,
): Promise<void> {
  const local = await readLocalAvatar()
  if (local?.pending) return
  if (local && local.serverUrl === serverUrl && (serverUrl === null || local.blob)) return
  if (serverUrl === null) {
    await writeLocalAvatar({ blob: null, serverUrl: null, pending: null })
    return
  }
  const blob = await fetchImage(serverUrl).catch(() => null)
  if (blob) await writeLocalAvatar({ blob, serverUrl, pending: null })
}

async function defaultFetchImage(url: string): Promise<Blob | null> {
  if (!/^\/media\/[\w./-]+$/.test(url) || url.includes('..')) return null
  const res = await fetch(url)
  return res.ok ? res.blob() : null
}

/**
 * What to draw for the user's own photo: the local copy when there is one (a
 * pending pick, or the last server photo seen), nothing after a removal, and
 * otherwise the server url as is.
 */
export function avatarToShow(
  local: LocalAvatar | undefined,
  serverUrl: string | null | undefined,
): { blob: Blob } | { url: string | null } {
  if (local?.blob) return { blob: local.blob }
  if (local?.pending === 'delete') return { url: null }
  return { url: serverUrl ?? null }
}

/** Test-only: forgets the in-memory fallback store. */
export function resetLocalAvatarForTests(): void {
  memory = undefined
  flushing = null
}
