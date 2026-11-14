import type { AppNotification } from '@/hooks/useNotifications'

export type ActivityEntry = AppNotification & { leida_at?: string | null }

/**
 * Whether the user already looked at this entry. Your own actions are saved
 * read at the moment they happen (back/notifications/models.py), so only a
 * read stamped later than that counts as seen: those leave the card, your own
 * actions stay.
 */
export function wasSeen(n: ActivityEntry): boolean {
  if (!n.read || !n.leida_at) return false
  return Date.parse(n.leida_at) - Date.parse(n.created_at) > 5000
}
