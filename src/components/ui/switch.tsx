import React from 'react'
import { cn } from '@/lib/utils'

export type SwitchProps = {
  checked: boolean
  onCheckedChange: (v: boolean) => void
  disabled?: boolean
  label?: React.ReactNode
  id?: string
  className?: string
}

export function Switch({ checked, onCheckedChange, disabled, label, id, className }: SwitchProps) {
  const uid = React.useId()
  const switchId = id ?? uid

  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <button
        id={switchId}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onCheckedChange(!checked)}
        className={cn(
          'relative h-5 w-9 shrink-0 cursor-pointer rounded-pill',
          'transition-colors duration-[120ms] ease-standard',
          'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
          'disabled:opacity-45 disabled:cursor-not-allowed',
          checked ? 'bg-primary' : 'bg-border-strong',
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            'absolute top-0.5 size-4 rounded-pill bg-white transition-[left] duration-[120ms] ease-standard',
            checked ? 'left-[18px]' : 'left-0.5',
          )}
        />
      </button>
      {label && (
        <label htmlFor={switchId} className="cursor-pointer text-md text-foreground">
          {label}
        </label>
      )}
    </span>
  )
}
