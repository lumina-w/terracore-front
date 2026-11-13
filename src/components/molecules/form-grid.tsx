import React from 'react'
import { cn } from '@/lib/utils'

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

/**
 * The field layout of every create, edit and exit modal: always two columns,
 * fields paired in order. Only parity decides the width: with an odd number of
 * fields the last one takes the whole row, otherwise every field is one
 * column, notes and chip groups included. Fields that render nothing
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
  const lastWide = items.length % 2 === 1

  return (
    <div className={cn('grid grid-cols-2 gap-x-3 gap-y-4 md:gap-x-4', className)}>
      {items.map((el, i) => (
        <div
          key={el.key ?? i}
          className={cn('min-w-0', lastWide && i === items.length - 1 && 'col-span-2')}
        >
          {el}
        </div>
      ))}
    </div>
  )
}
