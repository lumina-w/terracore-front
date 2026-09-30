import React from 'react'
import { cn } from '@/lib/utils'

type NoticeProps = {
  tone?: 'info' | 'success' | 'warning' | 'error' | 'brand'
  icon?: React.ReactNode
  children: React.ReactNode
  className?: string
}

const toneClass = {
  brand: 'bg-primary-50 border-primary-100 text-primary',
  info: 'bg-info-100 border-info-300 text-info-foreground',
  success: 'bg-success-100 border-success-300 text-success-foreground',
  warning: 'bg-warning-100 border-warning-300 text-warning-foreground',
  error: 'bg-destructive-100 border-destructive-300 text-destructive-900',
}

export function Notice({ tone = 'brand', icon, children, className }: NoticeProps) {
  return (
    <div
      className={cn(
        'flex items-center gap-2.5 rounded-lg border px-3.5 py-3 text-sm',
        toneClass[tone],
        className,
      )}
    >
      {icon}
      <span>{children}</span>
    </div>
  )
}
