import React from 'react'
import { Button, type ButtonProps } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Popover } from '@/components/ui/popover'

export type MoreAction = {
  label: string
  icon: string
  onClick: () => void
  /** A destructive action, shown in red when no explicit `variant` is set. */
  danger?: boolean
  /** Visual hierarchy of the action button inside the menu. */
  variant?: ButtonProps['variant']
}

/**
 * The primary "Más acciones" button of an info modal footer and its horizontal
 * bar of module actions, in a `Popover` (so the modal's `overflow-hidden` card
 * cannot clip it). Opens below the button when it fits, so it does not cover the
 * modal body, and flips above it when a tall modal leaves no room underneath.
 * Closes on a pick, a click outside or Escape (which leaves the modal open).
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
    if (
      e.key !== 'ArrowDown' &&
      e.key !== 'ArrowUp' &&
      e.key !== 'ArrowRight' &&
      e.key !== 'ArrowLeft'
    )
      return
    e.preventDefault()
    const items = [
      ...(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []),
    ]
    const i = items.indexOf(document.activeElement as HTMLButtonElement)
    const forward = e.key === 'ArrowDown' || e.key === 'ArrowRight'
    const next = forward ? (i + 1) % items.length : (i - 1 + items.length) % items.length
    items[next]?.focus()
  }

  if (actions.length === 0) return null
  return (
    <>
      <Button
        variant={open ? 'outline-primary' : 'primary'}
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
        side="auto"
        align="end"
        gap={24}
        role="menu"
        ariaLabel="Más acciones"
        onKeyDown={onMenuKey}
        className="rounded-xl p-2"
      >
        <ActionsBar
          ref={menuRef}
          itemRole="menuitem"
          actions={actions}
          onPick={() => setOpen(false)}
        />
      </Popover>
    </>
  )
}

type BarAction = MoreAction & { key?: string; disabled?: boolean; loading?: boolean }

/**
 * The row of action buttons inside "Más acciones" and inside a table row's
 * overflow menu: one look for both, equal widths, listed least to most
 * important so the main action sits on the right.
 */
export const ActionsBar = React.forwardRef<
  HTMLDivElement,
  {
    actions: BarAction[]
    onPick: () => void
    /** `menuitem` inside a `role="menu"` popover; plain buttons elsewhere. */
    itemRole?: 'menuitem'
  }
>(function ActionsBar({ actions, onPick, itemRole }, ref) {
  return (
    <div
      ref={ref}
      className="grid grid-flow-col auto-cols-fr items-center gap-2 max-sm:flex max-sm:flex-wrap"
      onClick={(e) => e.stopPropagation()}
    >
      {actions.map((a) => (
        <Button
          key={a.key ?? a.label}
          role={itemRole}
          size="sm"
          variant={a.variant ?? (a.danger ? 'danger' : 'outline')}
          disabled={a.disabled || a.loading}
          loading={a.loading}
          iconLeft={<Icon name={a.icon} size={15} />}
          onClick={() => {
            onPick()
            a.onClick()
          }}
        >
          {a.label}
        </Button>
      ))}
    </div>
  )
})
