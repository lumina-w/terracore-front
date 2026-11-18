import { useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * Animates its own height to follow its content, so a card that swaps what it shows
 * (login and signup, a step of a wizard) grows or shrinks smoothly instead of jumping.
 * The first height is the natural one, with no animation. A 4px gutter, outside the
 * measured box, keeps the focus rings of fields at the edges from being clipped.
 */
export function AutoHeight({ children, className }: { children: ReactNode; className?: string }) {
  const inner = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState<number | null>(null)

  useLayoutEffect(() => {
    const node = inner.current
    if (!node || typeof ResizeObserver === 'undefined') return
    const measure = () => setHeight(node.offsetHeight)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      className={cn(
        '-m-1 box-content overflow-visible p-1 transition-[height] duration-300 ease-[cubic-bezier(0.2,0,0.1,1)] motion-reduce:transition-none',
        className,
      )}
      style={height === null ? undefined : { height }}
    >
      <div ref={inner}>{children}</div>
    </div>
  )
}
