/**
 * Persistent storage for the offline data.
 *
 * Everything the app keeps on the device lives in IndexedDB: the Dexie tables,
 * the outbox with the changes not yet synced and the queue of deferred actions.
 * By default that storage is "best effort": a browser short of space may evict
 * the whole origin without asking, and with it work the server never received.
 * `navigator.storage.persist()` asks the browser to keep it until the user
 * clears it. The browser decides: Chromium grants it by its own heuristics (an
 * installed PWA gets it), Firefox may show a permission prompt, and a refusal
 * simply leaves things as they were.
 *
 * Because of that prompt it is asked only once there is a signed-in session,
 * never on the public login screen (`AuthProvider` calls it), and at most once
 * per page load.
 */
let asked = false

/**
 * Asks the browser, in the background, to keep this origin's storage. It
 * returns at once and never throws or rejects: a browser without the API, a
 * blocked storage or a refusal change nothing for the caller.
 */
export function requestPersistentStorage(): void {
  if (asked) return
  asked = true
  void persist()
}

async function persist(): Promise<void> {
  try {
    const storage = typeof navigator === 'undefined' ? undefined : navigator.storage
    if (typeof storage?.persist !== 'function') return
    // Already granted: nothing to ask, and no second prompt.
    if (typeof storage.persisted === 'function' && (await storage.persisted())) return
    await storage.persist()
  } catch {
    // Storage blocked or unavailable (private mode, a browser policy): it stays best effort.
  }
}
