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

export function Label({ htmlFor, required, optional, size, children, className }: LabelProps) {
  return (
    <label
      htmlFor={htmlFor}
      className={cn(
        'block font-semibold text-foreground mb-1',
        size === 'md' ? 'text-sm' : 'text-xs',
        className,
      )}
    >
      {children}
      {required && (
        <span aria-hidden="true" className="ml-0.5 text-destructive">
          *
        </span>
      )}
      {optional && <span className="ml-1 font-normal text-muted-foreground">(opcional)</span>}
    </label>
  )
}
