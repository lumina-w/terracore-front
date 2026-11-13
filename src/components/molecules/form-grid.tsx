import React from 'react'
import { cn } from '@/lib/utils'

/** A child that must take the whole row (a textarea, a chip group, a list of rows). */
const WIDE_RE = /(^|\s)(md:|sm:)?col-span-2(\s|$)/

function flatten(children: React.ReactNode): React.ReactElement[] {
  const out: React.ReactElement[] = []
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return
    if (child.type === React.Fragment) {
      out.push(...flatten((child.props as { children?: React.ReactNode }).children))
      return
    }
    out.push(child)
  })
  return out
}

function isWide(el: React.ReactElement): boolean {
  const props = el.props as { className?: unknown; 'data-wide'?: unknown }
  return (
    props['data-wide'] === true ||
    (typeof props.className === 'string' && WIDE_RE.test(props.className))
  )
}

/**
 * The field layout of every create, edit and exit modal: always two columns.
 * Fields pair up in order; when a run of fields between two full-width ones (a
 * textarea, a chip group, `data-wide`, or `col-span-2`) is odd, its last field
 * takes the whole row instead of leaving a hole. Fields that render nothing
 * (conditional ones) are not counted, so the rule follows what is on screen.
 */
export function FormGrid({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  const items = flatten(children)
  const spans = items.map(isWide)
  // Walk each run of normal fields; an odd run makes its last one wide.
  let run: number[] = []
  const closeRun = () => {
    if (run.length % 2 === 1) spans[run[run.length - 1]] = true
    run = []
  }
  items.forEach((_, i) => {
    if (spans[i]) closeRun()
    else run.push(i)
  })
  closeRun()

  return (
    <div className={cn('grid grid-cols-2 gap-x-3 gap-y-4 md:gap-x-4', className)}>
      {items.map((el, i) => (
        <div key={el.key ?? i} className={cn('min-w-0', spans[i] && 'col-span-2')}>
          {el}
        </div>
      ))}
    </div>
  )
}
