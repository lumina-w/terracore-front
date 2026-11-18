/**
 * Cache Storage that older builds of the service worker left on the device.
 *
 * The generated service worker used to have a Workbox route that kept the answer of every GET
 * under `/api/` in a cache named `api-cache`. Cache Storage is keyed by URL: no user, no token.
 * On a shared device the next account, with no network or a slow one, was answered with the
 * previous account's body as a normal 200, which `fetchWithAuth` took for a fresh answer. The
 * service worker now only precaches the app shell, and the offline copy of the API is
 * `lib/apiCache.ts` (Dexie, per user, wiped by `clearLocalData`).
 *
 * Workbox only cleans up its own precaches, so the cache of an existing install stays until
 * someone deletes it. That is all this module does.
 */

/** The `cacheName` of the removed route. Workbox uses a custom name as it is, with no prefix. */
export const LEGACY_API_CACHE = 'api-cache'

/**
 * Deletes that cache if the device still has it. It does nothing without the Cache API (an
 * insecure context, an old browser, jsdom) and never rejects, so a caller may leave it
 * un-awaited: it cannot fail or hold a sign-out.
 */
export async function dropLegacyApiCache(): Promise<void> {
  try {
    if (typeof window === 'undefined' || !('caches' in window)) return
    await window.caches.delete(LEGACY_API_CACHE)
  } catch {
    // Storage blocked or unavailable (private mode, a browser policy): nothing to clean up.
  }
}
