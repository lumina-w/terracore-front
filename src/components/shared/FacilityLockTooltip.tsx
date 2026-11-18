import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '@/components/ui/icon'

type Tip = { text: string; x: number; y: number }

const TIP_WIDTH = 260

/**
 * One tooltip for every row or card dimmed by a locked facility
 * (`lockedRowProps`): it follows the pointer over any element carrying
 * `data-locked-tip`, and a tap shows it for a moment on touch screens. Mounted
 * once in `AppLayout`, so a module only marks its rows.
 */
export function FacilityLockTooltip() {
  const [tip, setTip] = useState<Tip | null>(null)

  useEffect(() => {
    let hideTimer: ReturnType<typeof setTimeout> | undefined
    const tipOf = (e: Event) =>
      (e.target as Element | null)?.closest?.('[data-locked-tip]')?.getAttribute('data-locked-tip')

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      const text = tipOf(e)
      setTip(text ? { text, x: e.clientX, y: e.clientY } : null)
    }
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return
      const text = tipOf(e)
      clearTimeout(hideTimer)
      setTip(text ? { text, x: e.clientX, y: e.clientY } : null)
      if (text) hideTimer = setTimeout(() => setTip(null), 2500)
    }
    const onLeave = () => setTip(null)

    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('scroll', onLeave, true)
    document.documentElement.addEventListener('pointerleave', onLeave)
    return () => {
      clearTimeout(hideTimer)
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('scroll', onLeave, true)
      document.documentElement.removeEventListener('pointerleave', onLeave)
    }
  }, [])

  if (!tip) return null
  const left = Math.max(8, Math.min(tip.x + 14, window.innerWidth - TIP_WIDTH - 8))
  const below = tip.y + 18 + 80 < window.innerHeight
  return createPortal(
    <div
      role="tooltip"
      style={{
        position: 'fixed',
        left,
        top: below ? tip.y + 18 : undefined,
        bottom: below ? undefined : window.innerHeight - tip.y + 12,
        maxWidth: TIP_WIDTH,
      }}
      className="pointer-events-none z-[300] flex items-start gap-2 rounded-lg bg-primary-900 px-3 py-2 text-xs font-medium text-white shadow-lg animate-tc-fade-up"
    >
      <Icon name="lock" size={13} className="mt-px shrink-0" />
      <span>{tip.text}</span>
    </div>,
    document.body,
  )
}
