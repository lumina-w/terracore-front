import { useState, useRef, useEffect } from 'react'
import { Bell, CheckCheck } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { IconButton } from '@/components/ui/icon-button'
import { TextAction } from '@/components/ui/text-action'
import { useNotifications, type AppNotification } from '@/hooks/useNotifications'
import {
  getNotificationIcon,
  getNotificationPriority,
  getNotificationText,
  PRIORITY_STYLE,
} from '@/features/notifications/notificationTypes'

function fmtAgo(iso: string) {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  if (diff < 1) return 'ahora'
  if (diff < 60) return `hace ${diff} min`
  if (diff < 1440) return `hace ${Math.floor(diff / 60)} h`
  return `hace ${Math.floor(diff / 1440)} d`
}

export function NotificationBell() {
  const { notifications, unreadCount, markRead } = useNotifications()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()

  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  const handleOpen = () => {
    setOpen((o) => !o)
  }

  return (
    <div ref={ref} className="relative">
      <IconButton
        variant="ghost"
        onClick={handleOpen}
        data-tour="notifications"
        className="relative"
        aria-label="Notificaciones"
      >
        <Bell size={18} strokeWidth={1.75} />
        {unreadCount > 0 && (
          <span className="absolute top-1.5 right-1.5 size-[7px] rounded-pill bg-accent ring-2 ring-background" />
        )}
      </IconButton>

      {open && (
        <div className="absolute top-full right-0 z-[300] mt-2 flex max-h-[480px] w-[340px] animate-tc-fade-up flex-col overflow-hidden rounded-xl border border-border bg-white shadow-xl max-md:fixed max-md:inset-x-4 max-md:top-16 max-md:w-auto">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <span className="text-md font-semibold text-foreground">Notificaciones</span>
            <TextAction
              icon={<CheckCheck size={14} />}
              disabled={!notifications.some((n) => !n.read)}
              onClick={() => markRead()}
            >
              Marcar todas como leídas
            </TextAction>
          </div>

          <div className="max-h-[360px] flex-1 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="py-12 text-center text-sm text-muted-foreground">
                Sin notificaciones
              </div>
            ) : (
              notifications.map((n) => <NotifItem key={n.id} n={n} />)
            )}
          </div>

          <div className="flex shrink-0 justify-center border-t border-border bg-background px-4 py-2.5">
            <TextAction
              icon={<Bell size={14} />}
              onClick={() => {
                setOpen(false)
                navigate('/actividad')
              }}
            >
              Ver todas las notificaciones
            </TextAction>
          </div>
        </div>
      )}
    </div>
  )
}

function NotifItem({ n }: { n: AppNotification }) {
  const cfg = getNotificationIcon(n.type)
  const pStyle = PRIORITY_STYLE[getNotificationPriority(n.type)]
  return (
    <div
      className={cn(
        'flex gap-3 border-b border-muted px-4 py-3 last:border-0',
        'transition-colors duration-[120ms] hover:bg-background',
        !n.read && pStyle.bg,
      )}
    >
      <div
        className={cn(
          'mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px]',
          cfg.bg,
        )}
      >
        <Icon name={cfg.icon} size={16} strokeWidth={1.75} className={cfg.color} />
      </div>
      <div className="min-w-0 flex-1">
        <p className={cn('text-sm leading-snug text-foreground', !n.read && 'font-semibold')}>
          {getNotificationText(n)}
        </p>
        <p className="mt-1 text-2xs text-placeholder">{fmtAgo(n.created_at)}</p>
      </div>
      {!n.read && <span className={cn('mt-1.5 size-2 shrink-0 rounded-pill', pStyle.dot)} />}
    </div>
  )
}
