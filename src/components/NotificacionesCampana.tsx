import { useState } from 'react'
import { Icon } from '@/components/ui/icon'
import { Tooltip } from '@/components/ui/info-tip'
import { TextAction } from '@/components/ui/text-action'
import { Bell, CheckCheck } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { useNotifications, type AppNotification } from '@/hooks/useNotifications'
import {
  getNotificationPriority,
  getNotificationText,
  PRIORITY_STYLE,
  type NotificationPriority,
} from '@/features/notifications/notificationTypes'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { CustomSelect } from '@/components/shared/form-fields'
import { ModalFrame } from '@/components/molecules/modal-frame'
import { ModalCloseButton } from '@/components/molecules/modal-close'
import { NotificationDetailModal } from './NotificationDetailModal'
import { useToast } from '@/hooks/useToast'

function fmtAgo(iso: string) {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  if (diff < 1) return 'ahora'
  if (diff < 60) return `hace ${diff} min`
  if (diff < 1440) return `hace ${Math.floor(diff / 60)} h`
  return `hace ${Math.floor(diff / 1440)} d`
}

const ALL_PRIORITIES = 'Todas'
const PRIORITY_OPTIONS: { key: NotificationPriority; label: string }[] = [
  { key: 'critical', label: 'Críticas' },
  { key: 'operational', label: 'Operacionales' },
  { key: 'info', label: 'Informativas' },
]

export function NotificacionesCampana() {
  const { notifications, markRead, deleteNotification } = useNotifications()
  const showToast = useToast()
  const [open, setOpen] = useState(false)
  const [priority, setPriority] = useState<NotificationPriority | null>(null)
  const [selected, setSelected] = useState<AppNotification | null>(null)
  const navigate = useNavigate()

  const unreadCount = notifications.filter((n) => !n.read).length
  const visible = [...notifications]
    .filter((n) => !priority || getNotificationPriority(n.type) === priority)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())

  const priorityLabel = PRIORITY_OPTIONS.find((p) => p.key === priority)?.label ?? ALL_PRIORITIES

  function handleItemClick(n: AppNotification) {
    if (!n.read) markRead([n.id])
    setSelected(n)
  }

  return (
    <>
      <Tooltip tip="Notificaciones" side="bottom" hoverOnly>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="relative size-[38px] rounded-lg inline-flex items-center justify-center
                     text-muted-foreground hover:bg-muted hover:text-foreground
                     transition-colors duration-[120ms] cursor-pointer"
          aria-label="Notificaciones"
        >
          <Bell size={18} strokeWidth={1.75} />
          {unreadCount > 0 && (
            <span
              className="absolute top-1 right-1 min-w-[18px] h-[18px] px-1
                             rounded-full bg-accent text-white text-[10px] font-bold
                             flex items-center justify-center ring-2 ring-white leading-none tabular-nums"
            >
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>
      </Tooltip>

      {open && !selected && (
        <ModalFrame
          icon={<Bell size={20} />}
          title="Notificaciones"
          subtitle={
            unreadCount > 0
              ? `${unreadCount} sin leer`
              : 'Estás al día: no tienes notificaciones sin leer.'
          }
          onClose={() => setOpen(false)}
          mobile="dialog"
          footer={
            <>
              <ModalCloseButton onClick={() => setOpen(false)} />
              <Button
                variant="primary"
                iconLeft={<Bell size={16} />}
                onClick={() => {
                  setOpen(false)
                  navigate('/actividad')
                }}
              >
                Ver todas las notificaciones
              </Button>
            </>
          }
        >
          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap items-end gap-2">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <Label htmlFor="campana-filtro-prioridad" className="mb-0 text-xs">
                  Prioridad
                </Label>
                <CustomSelect
                  id="campana-filtro-prioridad"
                  value={priorityLabel}
                  options={[ALL_PRIORITIES, ...PRIORITY_OPTIONS.map((p) => p.label)]}
                  onChange={(v) =>
                    setPriority(PRIORITY_OPTIONS.find((p) => p.label === v)?.key ?? null)
                  }
                />
              </div>
              <Button
                variant="secondary"
                disabled={unreadCount === 0}
                iconLeft={<CheckCheck size={16} />}
                onClick={async () => {
                  await markRead()
                  showToast('Todas las notificaciones quedaron como leídas')
                }}
              >
                Marcar todas como leídas
              </Button>
            </div>

            <div className="overflow-hidden rounded-xl border border-border">
              {visible.length === 0 ? (
                <div className="py-12 text-center text-sm text-muted-foreground">
                  <p className="mb-1 text-base font-semibold text-foreground">
                    {priority ? 'Sin notificaciones en esta categoría' : 'Sin notificaciones'}
                  </p>
                  <p>
                    {priority
                      ? 'Prueba con otra prioridad.'
                      : 'Cuando haya actividad, aparecerá aquí.'}
                  </p>
                </div>
              ) : (
                visible.map((n) => (
                  <NotifItem
                    key={n.id}
                    n={n}
                    onMarkRead={async () => {
                      await markRead([n.id])
                      showToast('Notificación marcada como leída')
                    }}
                    onClick={() => handleItemClick(n)}
                  />
                ))
              )}
            </div>
          </div>
        </ModalFrame>
      )}

      {selected && (
        <NotificationDetailModal
          notification={selected}
          onClose={() => setSelected(null)}
          onNavigate={() => {
            setSelected(null)
            setOpen(false)
          }}
          onDelete={async (id) => {
            await deleteNotification(id)
            showToast('Notificación eliminada')
          }}
        />
      )}
    </>
  )
}

function NotifItem({
  n,
  onMarkRead,
  onClick,
}: {
  n: AppNotification
  onMarkRead: () => void
  onClick: () => void
}) {
  const style = PRIORITY_STYLE[getNotificationPriority(n.type)]

  return (
    <div
      onClick={onClick}
      className={cn(
        'flex min-w-0 gap-3 px-4 py-3 border-b border-border last:border-0',
        'transition-colors duration-[120ms] cursor-pointer hover:bg-muted/30',
        !n.read && style.bg,
      )}
    >
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            'break-words text-sm leading-snug text-foreground',
            n.read ? 'font-normal' : 'font-semibold',
          )}
        >
          {getNotificationText(n)}
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">{fmtAgo(n.created_at)}</p>
      </div>

      {!n.read && (
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <span className={cn('mt-1 size-2 rounded-full', style.dot)} />
          <TextAction
            onClick={(e) => {
              e.stopPropagation()
              onMarkRead()
            }}
            icon={<Icon name="check" size={13} />}
            className="whitespace-nowrap text-xs"
          >
            Marcar leída
          </TextAction>
        </div>
      )}
    </div>
  )
}
