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
 * Marks a field that holds two controls side by side (the identity document: type and
 * number), so it always takes a whole row of the `FormGrid`.
 */
export function FormGridWide({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}

/**
 * The field layout of every create, edit and exit modal: two columns from md (one on a phone),
 * fields paired in order. Only the last field takes the whole row when the
 * rendered field count is odd. `FormGridWide` is the explicit exception for a
 * compound control that must use a complete row. Fields that render nothing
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
  const isWide = (el: React.ReactElement) => el.type === FormGridWide
  const spans = items.map(isWide)
  let lastWide = -1
  for (let i = 0; i < items.length; i++) if (spans[i]) lastWide = i
  const trailingCount = items.length - 1 - lastWide
  const last = items.length - 1
  if (trailingCount % 2 === 1 && last >= 0 && !spans[last]) spans[last] = true

  return (
    // One column on a phone (two squeeze placeholders, labels and chip groups at
    // 375px); the pairing and the odd-run rule apply from md up.
    <div className={cn('grid grid-cols-1 gap-x-4 gap-y-4 md:grid-cols-2', className)}>
      {items.map((el, i) => (
        <div key={el.key ?? i} className={cn('min-w-0', spans[i] && 'md:col-span-2')}>
          {el}
        </div>
      ))}
    </div>
  )
}
