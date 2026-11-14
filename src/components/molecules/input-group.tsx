import React from 'react'
import { cn } from '@/lib/utils'
import { Label } from '@/components/ui/label'
import { CircleAlert } from 'lucide-react'
import type { InputProps } from '@/components/ui/input'
import { FieldRule, type FieldRuleItem } from '@/components/ui/field-rule'
import { InfoTip } from '@/components/ui/info-tip'

type InputGroupProps = {
  id?: string
  label: React.ReactNode
  required?: boolean
  optional?: boolean
  helper?: React.ReactNode
  error?: React.ReactNode
  hint?: React.ReactNode
  /** Short explanation behind a help icon next to the label. */
  tip?: React.ReactNode
  /** Checks shown under the field while it is being filled ("Al menos 2 caracteres"); an error replaces them. */
  rules?: FieldRuleItem[]
  size?: 'sm' | 'md' | 'lg'
  children: React.ReactElement<InputProps>
  className?: string
}

export function InputGroup({
  id,
  label,
  required,
  optional,
  helper,
  error,
  hint,
  tip,
  rules,
  size,
  children,
  className,
}: InputGroupProps) {
  const uid = React.useId()
  const fieldId = id ?? uid
  const helpId = `${fieldId}-help`
  const hasError = Boolean(error)

  const child = React.cloneElement(children, {
    id: fieldId,
    ...(size && { size }),
    invalid: hasError || children.props.invalid,
    ...(helper || error ? { 'aria-describedby': helpId } : {}),
  } as Partial<InputProps>)

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1">
          <Label
            htmlFor={fieldId}
            required={required}
            optional={optional}
            size={size === 'sm' ? 'sm' : 'md'}
            className="mb-0"
          >
            {label}
          </Label>
          {tip && <InfoTip label={String(label)}>{tip}</InfoTip>}
        </span>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </div>
      {child}
      {(helper || error) && (
        <p
          id={helpId}
          className={cn(
            'text-xs',
            hasError
              ? 'flex items-center gap-1.5 font-medium text-destructive-900'
              : 'text-muted-foreground',
          )}
        >
          {hasError && <CircleAlert size={14} strokeWidth={1.75} aria-hidden />}
          {hasError ? error : helper}
        </p>
      )}
      {!hasError && rules && rules.length > 0 && (
        <div className="mt-0.5 flex flex-col gap-1">
          {rules.map((r) => (
            <FieldRule key={r.label} ok={r.ok} label={r.label} />
          ))}
        </div>
      )}
    </div>
  )
}
