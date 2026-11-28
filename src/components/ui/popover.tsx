import React from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '@/components/ui/icon'
import { useEscapeToClose } from '@/hooks/useEscapeToClose'
import { cn } from '@/lib/utils'

const GAP = 4
const EDGE = 8

// Open popovers, innermost last: a click inside a popover opened from another
// one (the calendar of a date filter) is not a click outside the outer one.
const openStack: HTMLElement[] = []

export type PopoverProps = {
  open: boolean
  /** What the popover hangs from: its trigger, or a box on screen (a chart segment). */
  anchor: React.RefObject<HTMLElement | null> | DOMRect
  onClose?: () => void
  /** `auto` opens below and flips above without room; `auto-top` prefers above; `right` / `left` open beside the anchor. */
  side?: 'auto' | 'auto-top' | 'bottom' | 'top' | 'right' | 'left'
  align?: 'start' | 'center' | 'end'
  /**
   * A tooltip: it only shows text, so it takes no pointer, never closes on a press
   * outside or Escape (its trigger decides), and gets `role="tooltip"`.
   */
  tooltip?: boolean
  id?: string
  /** Extra distance in px between the anchor and the popover (defaults to 4). */
  gap?: number
  /** At least as wide as the trigger. */
  matchAnchorWidth?: boolean
  minWidth?: number
  width?: number
  role?: React.AriaRole
  ariaLabel?: string
  className?: string
  onKeyDown?: React.KeyboardEventHandler<HTMLDivElement>
  children: React.ReactNode
}

/**
 * The one floating layer of the app: every dropdown, select menu, column filter
 * and action menu opens through it. It is portaled to `document.body` with fixed
 * coordinates (a modal's `overflow-hidden` card cannot clip it), follows its
 * trigger on scroll and resize, stays inside the viewport, and closes on a click
 * outside it or its trigger and on Escape (which closes only the popover, not
 * the modal under it).
 */
export function Popover({
  open,
  anchor,
  onClose,
  side = 'auto',
  align = 'start',
  gap = GAP,
  matchAnchorWidth = false,
  minWidth,
  width,
  role,
  ariaLabel,
  className,
  onKeyDown,
  tooltip = false,
  id,
  children,
}: PopoverProps) {
  const ref = React.useRef<HTMLDivElement>(null)
  useEscapeToClose(onClose, open && !tooltip)
  const anchorEl = (): HTMLElement | null => ('current' in anchor ? anchor.current : null)

  const place = React.useCallback(() => {
    const el = ref.current
    const r = 'current' in anchor ? anchor.current?.getBoundingClientRect() : anchor
    if (!el || !r) return
    const vw = window.innerWidth
    const vh = window.innerHeight
    const w = width ?? Math.max(minWidth ?? 0, matchAnchorWidth ? r.width : 0)
    if (w) el.style.minWidth = `${Math.min(w, vw - EDGE * 2)}px`
    if (width) el.style.width = `${Math.min(width, vw - EDGE * 2)}px`
    const ew = el.offsetWidth
    const eh = el.offsetHeight
    if (side === 'right' || side === 'left') {
      const spaceRight = vw - r.right - gap - EDGE
      const spaceLeft = r.left - gap - EDGE
      const left =
        side === 'left'
          ? ew <= spaceLeft || spaceLeft >= spaceRight
            ? Math.max(EDGE, r.left - gap - ew)
            : Math.min(vw - ew - EDGE, r.right + gap)
          : ew <= spaceRight
            ? r.right + gap
            : Math.max(EDGE, r.left - gap - ew)
      const rawTop =
        align === 'start' ? r.top : align === 'end' ? r.bottom - eh : r.top + r.height / 2 - eh / 2
      const top = Math.max(EDGE, Math.min(rawTop, vh - eh - EDGE))
      el.style.top = `${top}px`
      el.style.left = `${left}px`
      el.style.maxHeight = `${Math.max(120, vh - EDGE * 2)}px`
      el.style.visibility = 'visible'
      return
    }
    const below = vh - r.bottom - gap - EDGE
    const above = r.top - gap - EDGE
    const up =
      side === 'top' ||
      (side === 'auto' && eh > below && above > below) ||
      (side === 'auto-top' && (eh <= above || above > below))
    const top = up ? Math.max(EDGE, r.top - gap - eh) : r.bottom + gap
    const rawLeft =
      align === 'end' ? r.right - ew : align === 'center' ? r.left + r.width / 2 - ew / 2 : r.left
    const left = Math.max(EDGE, Math.min(rawLeft, vw - ew - EDGE))
    el.style.top = `${top}px`
    el.style.left = `${left}px`
    el.style.maxHeight = `${Math.max(120, up ? above : below)}px`
    el.style.visibility = 'visible'
  }, [anchor, side, align, gap, matchAnchorWidth, minWidth, width])

  React.useLayoutEffect(() => {
    if (open) place()
  })

  // Read at event time, so the effect below runs once per opening and the stack
  // order (outer before inner) never changes while both are open.
  const latest = React.useRef({ onClose, place })
  React.useLayoutEffect(() => {
    latest.current = { onClose, place }
  })

  React.useEffect(() => {
    if (!open) return
    const me = ref.current
    const onMove = () => latest.current.place()
    window.addEventListener('resize', onMove)
    window.addEventListener('scroll', onMove, true)
    if (tooltip)
      return () => {
        window.removeEventListener('resize', onMove)
        window.removeEventListener('scroll', onMove, true)
      }
    if (me) openStack.push(me)
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (me?.contains(t) || anchorEl()?.contains(t)) return
      const inner = openStack.slice(me ? openStack.indexOf(me) + 1 : 0)
      if (inner.some((el) => el.contains(t))) return
      latest.current.onClose?.()
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => {
      if (me) openStack.splice(openStack.indexOf(me), 1)
      document.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('resize', onMove)
      window.removeEventListener('scroll', onMove, true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, anchor, tooltip])

  if (!open) return null
  return createPortal(
    <div
      ref={ref}
      id={id}
      role={tooltip ? 'tooltip' : role}
      aria-label={ariaLabel}
      data-popover=""
      onKeyDown={onKeyDown}
      style={{ position: 'fixed', top: 0, left: 0, zIndex: 9999, visibility: 'hidden' }}
      className={cn(
        'flex flex-col overflow-y-auto rounded-lg border border-border bg-white shadow-lg animate-tc-fade-up',
        tooltip && 'pointer-events-none',
        className,
      )}
    >
      {children}
    </div>,
    document.body,
  )
}

/**
 * One choice inside a `Popover` list: the check of the current value, an
 * optional icon and the label. Every select menu of the app uses it.
 */
export function PopoverOption({
  selected = false,
  icon,
  sub,
  size = 'md',
  onSelect,
  children,
}: {
  selected?: boolean
  icon?: string
  /** Secondary text on the right (a code, a unit). */
  sub?: React.ReactNode
  size?: 'sm' | 'md'
  onSelect: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-current={selected || undefined}
      // Picked on press, before the trigger loses focus; `detail === 0` is a keyboard click.
      onMouseDown={(e) => {
        e.preventDefault()
        onSelect()
      }}
      onClick={(e) => e.detail === 0 && onSelect()}
      className={cn(
        'flex w-full cursor-pointer items-center gap-2 px-3 text-left transition-colors duration-[100ms]',
        size === 'sm' ? 'py-1.5 text-sm' : 'py-2 text-md',
        selected ? 'bg-primary-50 font-semibold text-primary' : 'text-foreground hover:bg-muted',
      )}
    >
      <span className="w-[14px] shrink-0">
        {selected && <Icon name="check" size={size === 'sm' ? 11 : 13} className="text-primary" />}
      </span>
      {icon && <Icon name={icon} size={16} className="shrink-0" />}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {sub != null && sub !== '' && (
        <span className="shrink-0 text-xs font-normal text-muted-foreground">{sub}</span>
      )}
    </button>
  )
}
