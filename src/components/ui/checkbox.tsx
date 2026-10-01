import { Check } from 'lucide-react'
import React from 'react'
import { cn } from '@/lib/utils'

export type CheckboxProps = {
  checked?: boolean
  defaultChecked?: boolean
  onCheckedChange?: (v: boolean) => void
  disabled?: boolean
  label?: React.ReactNode
  description?: React.ReactNode
  size?: 'sm' | 'md'
  invalid?: boolean
  id?: string
  className?: string
}

export function Checkbox({
  checked,
  defaultChecked,
  onCheckedChange,
  disabled,
  label,
  description,
  size = 'md',
  invalid,
  id,
  className,
}: CheckboxProps) {
  const uid = React.useId()
  const inputId = id ?? uid
  const boxSize = size === 'sm' ? 16 : 18
  const checkSize = size === 'sm' ? 12 : 14

  return (
    <label
      htmlFor={inputId}
      className={cn(
        'flex items-start gap-2.5 cursor-pointer',
        disabled && 'opacity-45 cursor-not-allowed',
        className,
      )}
    >
      <span className="relative flex-shrink-0 mt-px" style={{ width: boxSize, height: boxSize }}>
        <input
          id={inputId}
          type="checkbox"
          checked={checked}
          defaultChecked={defaultChecked}
          disabled={disabled}
          onChange={(e) => onCheckedChange?.(e.target.checked)}
          aria-invalid={invalid || undefined}
          className="peer absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed z-10"
        />
        <span
          className={cn(
            'absolute inset-0 flex items-center justify-center rounded-[5px] border-[1.5px]',
            'border-border-strong bg-white text-transparent',
            'transition-colors duration-[120ms] ease-[cubic-bezier(0.2,0,0.1,1)]',
            'peer-checked:bg-primary peer-checked:border-primary peer-checked:text-white',
            'peer-hover:border-primary',
            'peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring',
            invalid && 'border-destructive',
          )}
        >
          <Check size={checkSize} strokeWidth={2.25} />
        </span>
      </span>
      {(label || description) && (
        <span className="flex flex-col">
          {label && <span className="text-md leading-5 text-foreground">{label}</span>}
          {description && (
            <span className="text-xs text-muted-foreground mt-0.5">{description}</span>
          )}
        </span>
      )}
    </label>
  )
}
