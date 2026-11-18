import { CircleHelp } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Popover, type PopoverProps } from '@/components/ui/popover'

import { cn } from '@/lib/utils'

const TIP_WIDTH = 264
const TOOLTIP_CLASS =
  'rounded-2xl border border-border bg-card px-3.5 py-2.5 text-xs leading-relaxed text-foreground shadow-xl'

/**
 * Help icon with a short explanation. It opens on hover and on keyboard focus, and toggles on a
 * click or a tap (a touch screen has no hover), and closes with Escape, a tap outside or a
 * second tap. The text is wired to the button with `aria-describedby`, so a screen reader reads
 * it with the control, and the icon is a real button (44px target on mobile).
 */
export function InfoTip({
  label,
  children,
  className,
}: {
  /** Names what the tip is about: "Código de licencia". */
  label: string
  children: React.ReactNode
  className?: string
}) {
  const id = useId()
  const buttonRef = useRef<HTMLButtonElement>(null)
  // A press focuses the button too, but that focus is not "the keyboard arrived": ignoring it
  // keeps a tap from opening the tip twice (focus, then click) and so never closing it.
  const pressed = useRef(false)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [pinned, setPinned] = useState(false)
  const open = hovered || focused || pinned

  useEffect(() => {
    if (!open) return
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation()
        setPinned(false)
        setHovered(false)
        setFocused(false)
      }
    }
    document.addEventListener('keydown', onEscape, true)
    return () => document.removeEventListener('keydown', onEscape, true)
  }, [open])

  useEffect(() => {
    if (!pinned) return
    const away = (e: Event) => {
      const t = e.target as Element | null
      if (!buttonRef.current?.contains(t)) {
        setPinned(false)
        setFocused(false)
      }
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [pinned])

  return (
    <>
      <button
        type="button"
        ref={buttonRef}
        aria-label={`Más información: ${label}`}
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        onClick={() => setPinned((p) => !p)}
        onPointerDown={() => {
          pressed.current = true
        }}
        // Only a mouse hovers; a touch screen emulates it after the tap, which would hold the tip open.
        onPointerEnter={(e) => {
          if (e.pointerType === 'mouse') setHovered(true)
        }}
        onPointerLeave={() => setHovered(false)}
        onFocus={() => {
          if (!pressed.current) setFocused(true)
        }}
        onBlur={() => {
          pressed.current = false
          setFocused(false)
        }}
        onKeyDown={(e) => {
          pressed.current = false
          if (e.key === 'Escape') {
            setPinned(false)
            setHovered(false)
            setFocused(false)
          }
        }}
        className={cn(
          'inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground',
          'hover:text-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
          'max-md:size-8',
          className,
        )}
      >
        <CircleHelp size={16} strokeWidth={1.9} aria-hidden />
      </button>
      {/* Above the icon when there is room, so the text does not cover the field it explains. */}
      <Popover
        open={open}
        anchor={buttonRef}
        tooltip
        id={id}
        side="auto-top"
        align="center"
        width={TIP_WIDTH}
        className={TOOLTIP_CLASS}
      >
        {children}
      </Popover>
    </>
  )
}

/**
 * Shared inline tooltip wrapper for arbitrary triggers (e.g. disabled action buttons).
 * Uses the shared Popover primitive in tooltip mode with hover, keyboard focus, and touch tap.
 */
export function Tooltip({
  tip,
  interactive = false,
  hoverOnly = false,
  side = 'auto-top',
  align = 'center',
  children,
  className,
}: {
  tip: React.ReactNode
  /** Keeps the tooltip open when moving the pointer onto it so buttons/links inside can be clicked. */
  interactive?: boolean
  hoverOnly?: boolean
  side?: PopoverProps['side']
  align?: PopoverProps['align']
  children: React.ReactNode
  className?: string
}) {
  const id = useId()
  const ref = useRef<HTMLSpanElement>(null)
  const closeTimer = useRef<number | null>(null)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [pinned, setPinned] = useState(false)
  const open = Boolean(tip) && (hovered || focused || pinned)

  const clearCloseTimer = () => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
  }

  const scheduleHoverClose = () => {
    clearCloseTimer()
    if (!interactive) {
      setHovered(false)
      return
    }
    closeTimer.current = window.setTimeout(() => setHovered(false), 120)
  }

  useEffect(() => () => clearCloseTimer(), [])

  useEffect(() => {
    if (!pinned || interactive) return
    const away = (e: Event) => {
      const t = e.target as Element | null
      if (!ref.current?.contains(t)) {
        setPinned(false)
        setFocused(false)
      }
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [pinned, interactive])

  return (
    <>
      <span
        ref={ref}
        aria-describedby={open ? id : undefined}
        onClick={() => {
          if (!hoverOnly) setPinned((p) => !p)
        }}
        onPointerEnter={(e) => {
          if (e.pointerType === 'mouse') {
            clearCloseTimer()
            setHovered(true)
          }
        }}
        onPointerLeave={scheduleHoverClose}
        onFocus={() => {
          if (!hoverOnly) setFocused(true)
        }}
        onBlur={() => setFocused(false)}
        className={cn('inline-flex', className)}
      >
        {children}
      </span>
      <Popover
        open={open}
        anchor={ref}
        tooltip={!interactive}
        role={interactive ? 'tooltip' : undefined}
        onClose={() => {
          setPinned(false)
          setHovered(false)
          setFocused(false)
        }}
        id={id}
        side={side}
        align={align}
        className={cn('max-w-[264px]', TOOLTIP_CLASS)}
      >
        {interactive ? (
          <div onPointerEnter={clearCloseTimer} onPointerLeave={scheduleHoverClose}>
            {tip}
          </div>
        ) : (
          tip
        )}
      </Popover>
    </>
  )
}
