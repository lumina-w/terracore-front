import React from 'react'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Popover } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

export type MoreAction = {
  label: string
  icon: string
  onClick: () => void
  /** A destructive action, shown in red. */
  danger?: boolean
}

/**
 * The primary "Más acciones" button of an info modal footer and its menu of the
 * module's own actions, in a `Popover` (so the modal's `overflow-hidden` card
 * cannot clip it). It opens upward from the footer and closes on a pick, a click
 * outside or Escape (which leaves the modal open).
 */
export function MoreActionsMenu({ actions }: { actions: MoreAction[] }) {
  const [open, setOpen] = React.useState(false)
  const buttonRef = React.useRef<HTMLButtonElement>(null)
  const menuRef = React.useRef<HTMLDivElement>(null)
  const close = React.useCallback(() => setOpen(false), [])

  React.useEffect(() => {
    if (open) menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus()
  }, [open])

  const onMenuKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const items = [
      ...(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []),
    ]
    const i = items.indexOf(document.activeElement as HTMLButtonElement)
    const next =
      e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length
    items[next]?.focus()
  }

  if (actions.length === 0) return null
  return (
    <>
      <Button
        variant="primary"
        aria-haspopup="menu"
        aria-expanded={open}
        iconLeft={<Icon name="ellipsis" size={16} />}
        onClick={(e) => {
          e.stopPropagation()
          buttonRef.current = e.currentTarget
          setOpen((o) => !o)
        }}
      >
        Más acciones
      </Button>
      <Popover
        open={open}
        anchor={buttonRef}
        onClose={close}
        side="top"
        align="end"
        minWidth={220}
        role="menu"
        ariaLabel="Más acciones"
        onKeyDown={onMenuKey}
        className="rounded-xl p-1"
      >
        <div ref={menuRef} className="flex flex-col" onClick={(e) => e.stopPropagation()}>
          {actions.map((a) => (
            <button
              key={a.label}
              type="button"
              role="menuitem"
              className={cn(
                'flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium outline-none hover:bg-background focus-visible:bg-background',
                a.danger ? 'text-destructive-900' : 'text-foreground',
              )}
              onClick={() => {
                setOpen(false)
                a.onClick()
              }}
            >
              <Icon name={a.icon} size={16} />
              {a.label}
            </button>
          ))}
        </div>
      </Popover>
    </>
  )
}
