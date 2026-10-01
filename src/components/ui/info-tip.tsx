import { CircleHelp } from 'lucide-react'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { cn } from '@/lib/utils'

const TIP_WIDTH = 264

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
  const [rect, setRect] = useState<DOMRect | null>(null)
  const open = hovered || focused || pinned

  const place = useCallback(() => {
    setRect(buttonRef.current?.getBoundingClientRect() ?? null)
  }, [])

  useEffect(() => {
    if (!open) return
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, place])

  useEffect(() => {
    if (!pinned) return
    const away = (e: Event) => {
      const t = e.target as Element | null
      if (!buttonRef.current?.contains(t) && !t?.closest(`[data-tip="${CSS.escape(id)}"]`)) {
        setPinned(false)
        setFocused(false)
      }
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [pinned, id])

  const width = Math.min(
    TIP_WIDTH,
    typeof window === 'undefined' ? TIP_WIDTH : window.innerWidth - 24,
  )
  const left = rect
    ? Math.max(12, Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - 12))
    : 0
  // Above the icon when there is room, so the text does not cover the field it explains.
  const above = rect !== null && rect.top > 190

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
      {open &&
        rect &&
        createPortal(
          <div
            id={id}
            role="tooltip"
            data-tip={id}
            style={{
              position: 'fixed',
              ...(above ? { bottom: window.innerHeight - rect.top + 8 } : { top: rect.bottom + 8 }),
              left,
              width,
              zIndex: 10000,
            }}
            className="pointer-events-none animate-tc-fade-up rounded-lg bg-sidebar px-3 py-2.5 text-xs leading-relaxed text-white shadow-lg"
          >
            {children}
          </div>,
          document.body,
        )}
    </>
  )
}
