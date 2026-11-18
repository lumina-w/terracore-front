/**
 * Something the user did changed what the activity feed (panel, historial,
 * campana) shows. The backend writes an entry for every change, the author's
 * included, so a screen that already loaded the feed has to ask again.
 *
 * `fetchWithAuth` announces it after any successful write to the API, which
 * covers the REST actions, the CSV imports and the `/sync/` push in one place.
 */
export const ACTIVITY_CHANGED = 'tc:activity-changed'

export function announceActivity(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(ACTIVITY_CHANGED))
}

/**
 * True for a write to the API that may have left an entry in the feed. Reading
 * the feed or marking it read never does, and neither does the session (login,
 * refresh, password), except `auth/users`, whose changes are `user_*` entries.
 */
export function mayChangeActivity(url: string, method: string): boolean {
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return false
  if (!url.includes('/api/')) return false
  if (url.includes('/notifications/')) return false
  if (url.includes('/auth/') && !url.includes('/auth/users')) return false
  return true
}
