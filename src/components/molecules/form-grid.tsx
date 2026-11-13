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
 * fields paired in order. Only parity decides the width: a field left alone on
 * its row (the last of an odd run, or the one right before a `FormGridWide`)
 * takes the whole row, otherwise every field is one column, notes and chip
 * groups included. Fields that render nothing (conditional ones) are not
 * counted, so the rule follows what is on screen.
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
  const spans = items.map(() => false)
  let run: number[] = []
  const closeRun = () => {
    if (run.length % 2 === 1) spans[run[run.length - 1]] = true
    run = []
  }
  items.forEach((el, i) => {
    if (isWide(el)) {
      closeRun()
      spans[i] = true
    } else run.push(i)
  })
  closeRun()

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
