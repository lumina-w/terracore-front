import React from 'react'
import { cn } from '@/lib/utils'

export type LabelProps = {
  htmlFor: string
  required?: boolean
  optional?: boolean
  size?: 'sm' | 'md'
  children: React.ReactNode
  className?: string
}

export function Label({ htmlFor, required, optional, children, className }: LabelProps) {
  return (
    <label
      htmlFor={htmlFor}
      className={cn('block text-xs font-semibold text-foreground mb-1', className)}
    >
      {children}
      {required && (
        <span aria-hidden="true" className="ml-0.5 text-accent">
          *
        </span>
      )}
      {optional && <span className="ml-1 font-normal text-muted-foreground">(opcional)</span>}
    </label>
  )
}
