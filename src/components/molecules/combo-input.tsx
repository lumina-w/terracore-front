import { useCallback, useRef, useState } from 'react'
import { FIELD_MOBILE } from '@/components/shared/form-fields'
import { Icon } from '@/components/ui/icon'
import { Popover, PopoverOption } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

/**
 * Free text with suggestions: the `Popover` lists the values already in use
 * (Ubicación of animals and crops), and anything else can still be typed.
 */
export function ComboInput({
  value,
  options,
  onChange,
  placeholder,
  id,
  invalid,
}: {
  value: string
  options: string[]
  onChange: (v: string) => void
  placeholder?: string
  id?: string
  invalid?: boolean
}) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const close = useCallback(() => setOpen(false), [])

  const filtered = options.filter(
    (o) => !value.trim() || o.toLowerCase().includes(value.trim().toLowerCase()),
  )

  return (
    <div ref={wrapRef} className="relative" data-combo-wrap="">
      <input
        id={id}
        aria-invalid={invalid || undefined}
        className={cn(
          'w-full h-10 px-3 pr-9 border border-border rounded-lg text-md text-foreground bg-white placeholder:text-placeholder',
          'transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring',
          invalid &&
            'border-destructive shadow-[0_0_0_3px_var(--color-ring-error)] focus:ring-ring-error',
          FIELD_MOBILE,
        )}
        value={value}
        placeholder={placeholder}
        onChange={(e) => {
          onChange(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
      />
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Ver opciones"
        aria-expanded={open}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground cursor-pointer"
      >
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={14} />
      </button>
      <Popover
        open={open && filtered.length > 0}
        anchor={wrapRef}
        onClose={close}
        matchAnchorWidth
        className="overflow-hidden"
      >
        <div data-combo-drop="" className="overflow-y-auto max-h-[200px] py-1">
          {filtered.map((opt) => (
            <PopoverOption
              key={opt}
              selected={opt === value}
              onSelect={() => {
                onChange(opt)
                setOpen(false)
              }}
            >
              {opt}
            </PopoverOption>
          ))}
        </div>
      </Popover>
    </div>
  )
}
