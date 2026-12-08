import React from 'react'
import { cn } from '@/lib/utils'
import { INPUT_SIZE, type InputSize } from '@/components/ui/input-size'
import { Tooltip } from '@/components/ui/info-tip'

export type { InputSize }

export type InputProps = {
  size?: InputSize
  invalid?: boolean
  iconLeft?: React.ReactNode
  iconRight?: React.ReactNode
  prefix?: string
  suffix?: string
  /** Explanation shown whenever this input is disabled. */
  disabledTip?: React.ReactNode
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'>

export const Input = React.forwardRef<HTMLInputElement, InputProps>(function Input(
  { size = 'md', invalid, iconLeft, iconRight, prefix, suffix, disabledTip, className, ...props },
  ref,
) {
  const hasLeft = Boolean(iconLeft ?? prefix)
  const hasRight = Boolean(iconRight ?? suffix)

  const control = (
    <div className={cn('group relative flex items-center')}>
      {hasLeft && (
        <span className="absolute left-3 flex items-center text-muted-foreground pointer-events-none">
          {prefix ? <span className="text-md">{prefix}</span> : iconLeft}
        </span>
      )}
      <input
        ref={ref}
        className={cn(
          'w-full rounded-lg border border-border bg-white text-md text-foreground',
          'placeholder:text-placeholder',
          'transition-[border-color,box-shadow] duration-[120ms]',
          'focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring',
          'disabled:bg-muted disabled:text-muted-foreground disabled:cursor-not-allowed',
          'read-only:bg-muted',
          INPUT_SIZE[size],
          hasLeft ? 'pl-[38px]' : size === 'lg' ? 'pl-3.5' : 'pl-3',
          hasRight ? 'pr-[38px]' : size === 'lg' ? 'pr-3.5' : 'pr-3',
          invalid &&
            'border-destructive shadow-[0_0_0_3px_var(--color-ring-error)] focus:ring-ring-error',
          className,
        )}
        aria-invalid={invalid || undefined}
        {...props}
      />
      {hasRight && (
        <span
          className={cn(
            'absolute right-3 flex items-center text-muted-foreground',
            suffix && 'pointer-events-none',
          )}
        >
          {suffix ? <span className="text-sm font-medium">{suffix}</span> : iconRight}
        </span>
      )}
    </div>
  )

  if (!props.disabled) return control
  return (
    <Tooltip
      tip={disabledTip ?? 'Este campo no se puede editar.'}
      hoverOnly
      className="block w-full"
    >
      <div className="w-full">{control}</div>
    </Tooltip>
  )
})
