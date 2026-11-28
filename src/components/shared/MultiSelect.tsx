import { useCallback, useRef, useState } from 'react'
import { Icon } from '@/components/ui/icon'
import { Popover, PopoverOption } from '@/components/ui/popover'
import { SearchField } from '@/components/molecules/search-field'
import { FIELD_MOBILE } from '@/components/shared/form-fields'
import { cn } from '@/lib/utils'

/**
 * `CustomSelect` for a field that takes several values: the same trigger and
 * `Popover` list, where each pick toggles its option and the menu stays open.
 * The trigger lists what is picked, or only `pickedText` when the form shows
 * the picks apart in a `SelectedList`. Forms use it instead of chips once there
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
  searchable,
  searchPlaceholder = 'Buscar…',
  pickedText,
}: {
  values: readonly string[]
  options: readonly { value: string; label: string; sub?: string }[]
  onChange: (next: string[]) => void
  placeholder?: string
  id?: string
  ariaLabel?: string
  invalid?: boolean
  disabled?: boolean
  searchable?: boolean
  searchPlaceholder?: string
  pickedText?: (count: number) => string
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const triggerRef = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => setOpen(false), [])
  const picked = options.filter((o) => values.includes(o.value))
  const toggle = (value: string) =>
    onChange(values.includes(value) ? values.filter((v) => v !== value) : [...values, value])
  const q = query.trim().toLowerCase()
  const shown =
    searchable && q
      ? options.filter(
          (o) => o.label.toLowerCase().includes(q) || (o.sub ?? '').toLowerCase().includes(q),
        )
      : options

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
        onClick={() => {
          setQuery('')
          setOpen((o) => !o)
        }}
        className={cn(
          'flex h-10 w-full cursor-pointer items-center justify-between rounded-lg border border-border bg-white px-3 text-left text-md text-foreground',
          'transition-[border-color,box-shadow] duration-[120ms] focus:border-primary focus:outline-none focus:ring-[3px] focus:ring-ring',
          'disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground',
          open && 'border-primary ring-[3px] ring-ring',
          invalid &&
            'border-destructive shadow-[0_0_0_3px_var(--color-ring-error)] focus:ring-ring-error',
          FIELD_MOBILE,
        )}
      >
        <span className={cn('truncate', picked.length === 0 && 'text-muted-foreground')}>
          {picked.length === 0
            ? placeholder
            : pickedText
              ? pickedText(picked.length)
              : picked.map((o) => o.label).join(', ')}
        </span>
        <Icon
          name={open ? 'chevron-up' : 'chevron-down'}
          size={14}
          className="ml-2 shrink-0 text-muted-foreground"
        />
      </button>
      <Popover
        open={open}
        anchor={triggerRef}
        onClose={close}
        matchAnchorWidth
        minWidth={searchable ? 256 : undefined}
        className="overflow-hidden"
      >
        <div className="flex min-h-0 flex-col">
          {searchable && (
            <div className="border-b border-border p-2">
              <SearchField
                autoFocus
                value={query}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full"
              />
            </div>
          )}
          <div
            role="listbox"
            aria-multiselectable="true"
            className="max-h-[220px] overflow-y-auto py-1"
          >
            {shown.length === 0 ? (
              <p className="px-3 py-2 text-xs italic text-muted-foreground">
                {q ? 'Sin resultados' : 'Sin opciones disponibles'}
              </p>
            ) : (
              shown.map((o) => (
                <PopoverOption
                  key={o.value}
                  selected={values.includes(o.value)}
                  sub={o.sub}
                  onSelect={() => toggle(o.value)}
                >
                  {o.label}
                </PopoverOption>
              ))
            )}
          </div>
        </div>
      </Popover>
    </div>
  )
}
