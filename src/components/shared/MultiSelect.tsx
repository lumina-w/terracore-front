import { useCallback, useRef, useState } from 'react'
import { Icon } from '@/components/ui/icon'
import { Popover, PopoverOption } from '@/components/ui/popover'
import { FIELD_MOBILE } from '@/components/shared/form-fields'
import { cn } from '@/lib/utils'

/**
 * `CustomSelect` for a field that takes several values: the same trigger and
 * `Popover` list, where each pick toggles its option and the menu stays open.
 * The trigger lists what is picked. Forms use it instead of chips once there
 * are more than two options.
 */
export function MultiSelect({
  values,
  options,
  onChange,
  placeholder = 'Selecciona',
  id,
  ariaLabel,
  invalid,
  disabled,
}: {
  values: readonly string[]
  options: readonly { value: string; label: string }[]
  onChange: (next: string[]) => void
  placeholder?: string
  id?: string
  ariaLabel?: string
  invalid?: boolean
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => setOpen(false), [])
  const picked = options.filter((o) => values.includes(o.value))
  const toggle = (value: string) =>
    onChange(values.includes(value) ? values.filter((v) => v !== value) : [...values, value])

  return (
    <div className="relative">
      <button
        type="button"
        ref={triggerRef}
        id={id}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-invalid={invalid || undefined}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'flex h-10 w-full cursor-pointer items-center justify-between rounded-lg border border-border bg-white px-3 text-left text-md text-foreground',
          'transition-[border-color,box-shadow] duration-[120ms] focus:border-primary focus:outline-none focus:ring-[3px] focus:ring-ring',
          'disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground',
          open && 'border-primary ring-[3px] ring-ring',
          invalid && 'border-destructive',
          FIELD_MOBILE,
        )}
      >
        <span className={cn('truncate', picked.length === 0 && 'text-muted-foreground')}>
          {picked.length ? picked.map((o) => o.label).join(', ') : placeholder}
        </span>
        <Icon
          name={open ? 'chevron-up' : 'chevron-down'}
          size={14}
          className="ml-2 shrink-0 text-muted-foreground"
        />
      </button>
      <Popover open={open} anchor={triggerRef} onClose={close} matchAnchorWidth>
        <div
          role="listbox"
          aria-multiselectable="true"
          className="max-h-[220px] overflow-y-auto py-1"
        >
          {options.map((o) => (
            <PopoverOption
              key={o.value}
              selected={values.includes(o.value)}
              onSelect={() => toggle(o.value)}
            >
              {o.label}
            </PopoverOption>
          ))}
        </div>
      </Popover>
    </div>
  )
}
