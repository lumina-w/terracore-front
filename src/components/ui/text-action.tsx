import type { MouseEvent } from 'react'
import { cn } from '@/lib/utils'

interface TextActionProps {
  onClick: (e: MouseEvent<HTMLButtonElement>) => void
  children: React.ReactNode
  icon?: React.ReactNode
  className?: string
  disabled?: boolean
}

export function TextAction({ onClick, children, icon, className, disabled }: TextActionProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'inline-flex items-center gap-1.5 text-sm font-semibold text-accent cursor-pointer',
        'hover:text-accent-hover disabled:cursor-wait disabled:opacity-60',
        className,
      )}
    >
      {icon}
      {children}
    </button>
  )
}
