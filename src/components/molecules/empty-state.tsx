import React from 'react'
import { cn } from '@/lib/utils'

type EmptyStateProps = {
  icon?: React.ReactNode
  children: React.ReactNode
  action?: React.ReactNode
  className?: string
}

export function EmptyState({ icon, children, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-2 px-5 py-12 text-sm text-muted-foreground',
        className,
      )}
    >
      {icon}
      {children}
      {action}
    </div>
  )
}
