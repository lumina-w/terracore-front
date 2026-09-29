import { useState, useRef, useEffect } from 'react'
import { Bell } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { useNotifications, type AppNotification } from '@/hooks/useNotifications'
import { getNotificationIcon } from '@/features/notifications/notificationTypes'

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
      <button
        type="button"
        onClick={handleOpen}
        className="relative w-9 h-9 rounded-md inline-flex items-center justify-center
                   text-muted-foreground hover:bg-muted hover:text-foreground
                   transition-colors duration-[120ms] cursor-pointer"
        aria-label="Notificaciones"
      >
        <Bell size={18} strokeWidth={1.75} />
        {unreadCount > 0 && (
          <span
            className="absolute top-1.5 right-1.5 w-[7px] h-[7px] rounded-full
                           bg-orange-500 ring-2 ring-background"
          />
        )}
      </button>

      {open && (
        <div
          className="absolute right-0 top-full mt-2 w-[340px] max-h-[480px]
                        bg-card border border-border rounded-xl shadow-xl
                        overflow-hidden flex flex-col z-[300]
                        animate-in fade-in slide-in-from-top-2 duration-150"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
            <span className="text-sm font-semibold text-foreground">Notificaciones</span>
            {notifications.some((n) => !n.read) && (
              <button
                onClick={() => markRead()}
                className="text-xs text-primary hover:underline cursor-pointer"
              >
                Marcar todas como leídas
              </button>
            )}
          </div>

          <div className="overflow-y-auto flex-1 max-h-[360px]">
            {notifications.length === 0 ? (
              <div className="py-12 text-center text-sm text-muted-foreground">
                Sin notificaciones
              </div>
            ) : (
              notifications.map((n) => <NotifItem key={n.id} n={n} />)
            )}
          </div>

          <div className="px-4 py-2.5 border-t border-border bg-muted/50 shrink-0">
            <button
              onClick={() => {
                setOpen(false)
                navigate('/actividad')
              }}
              className="w-full text-xs text-center text-primary font-medium
                         hover:underline cursor-pointer transition-colors"
            >
              Ver todas las notificaciones →
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function NotifItem({ n }: { n: AppNotification }) {
  const cfg = getNotificationIcon(n.type)
  return (
    <div
      className={cn(
        'flex gap-3 px-4 py-3 border-b border-border last:border-0',
        'transition-colors duration-[120ms] hover:bg-muted/40',
        !n.read && 'bg-orange-50/40',
      )}
    >
      <div
        className={cn(
          'w-8 h-8 rounded-md flex items-center justify-center shrink-0 mt-0.5',
          cfg.bg,
        )}
      >
        <Icon name={cfg.icon} size={15} strokeWidth={1.75} className={cfg.color} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs text-foreground leading-snug">{n.message}</p>
        <p className="text-[11px] text-muted-foreground mt-1">{fmtAgo(n.created_at)}</p>
      </div>
      {!n.read && <span className="w-2 h-2 rounded-full bg-orange-500 shrink-0 mt-1.5" />}
    </div>
  )
}
