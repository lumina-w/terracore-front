import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon } from '@/components/ui/icon'
import { Popover, PopoverOption } from '@/components/ui/popover'
import { IconButton } from '@/components/ui/icon-button'
import { Tooltip } from '@/components/ui/info-tip'
import { SearchField } from '@/components/molecules/search-field'
import { cn } from '@/lib/utils'

/** Mobile: inputs are 48px high with a 12px radius. */
export const INPUT_MOBILE = 'max-md:h-12 max-md:rounded-xl max-md:text-base'
export const FIELD_MOBILE = `${INPUT_MOBILE} max-md:px-3.5`

// ── CustomSelect ─────────────────────────────────────────────────────────────
/** A choice whose stored value differs from what the menu shows. */
export type SelectOption = { value: string; label: string; sub?: string }

const toOption = (o: string | SelectOption): SelectOption =>
  typeof o === 'string' ? { value: o, label: o } : o

/**
 * The one select of the app (forms, filters, toolbars): a trigger plus a
 * `Popover` list, with an optional search box. Options are plain strings, or
 * `{ value, label, sub }` when the stored value is not the text shown.
 */
export function CustomSelect({
  value,
  options,
  onChange,
  placeholder,
  id,
  className,
  disabled,
  disabledTip,
  ariaLabel,
  invalid,
  icons,
  searchable,
  searchPlaceholder = 'Buscar…',
  headerAction,
  size = 'md',
  mobileIcon,
}: {
  value: string
  options: readonly (string | SelectOption)[]
  onChange: (v: string) => void
  placeholder?: string
  id?: string
  /** Height and radius of the trigger, to match the inputs around it. */
  className?: string
  disabled?: boolean
  /** Explanation shown when the select is disabled. */
  disabledTip?: React.ReactNode
  ariaLabel?: string
  invalid?: boolean
  /** Lucide icon name drawn before each option (keyed by option), in the menu and the trigger. */
  icons?: Readonly<Record<string, string>>
  /** Adds a search box at the top of the menu, for long option lists. */
  searchable?: boolean
  searchPlaceholder?: string
  /** Optional action rendered beside the search box above the options list. */
  headerAction?: React.ReactNode | ((query: string, close: () => void) => React.ReactNode)
  /** `sm` is the short pill of a filter row (Panel charts), beside the filter chips. */
  size?: 'md' | 'sm'
  /** Replaces the trigger label with this icon below the `sm` breakpoint. */
  mobileIcon?: string
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const triggerRef = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => setOpen(false), [])

  const declaredOptions = options.map(toOption)
  // The trigger must never name a value that the open menu cannot show. This
  // also keeps a placeholder visible as the first choice until the user picks one.
  const fallbackLabel = value || placeholder || ''
  const opts =
    fallbackLabel && !declaredOptions.some((o) => o.value === value)
      ? [{ value, label: fallbackLabel }, ...declaredOptions]
      : declaredOptions
  const selectedLabel = opts.find((o) => o.value === value)?.label ?? fallbackLabel
  const q = query.trim().toLowerCase()
  const shown =
    searchable && q
      ? opts.filter(
          (o) => o.label.toLowerCase().includes(q) || (o.sub ?? '').toLowerCase().includes(q),
        )
      : opts

  const control = (
    <div className="relative">
      <button
        type="button"
        ref={triggerRef}
        id={id}
        data-cs-trigger=""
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
          'w-full h-10 px-3 border border-border rounded-lg text-md text-foreground bg-white text-left flex items-center justify-between',
          'transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring cursor-pointer',
          'disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground',
          open && 'border-primary ring-[3px] ring-ring',
          invalid &&
            'border-destructive shadow-[0_0_0_3px_var(--color-ring-error)] focus:ring-ring-error',
          FIELD_MOBILE,
          size === 'sm' && 'h-8 rounded-full text-sm',
          mobileIcon &&
            'max-sm:!size-9 max-sm:justify-center max-sm:!px-0 max-sm:!rounded-[9px]',
          className,
        )}
      >
        {mobileIcon && <Icon name={mobileIcon} size={18} className="hidden max-sm:block" />}
        <span
          className={cn(
            'flex min-w-0 items-center gap-2',
            mobileIcon && 'max-sm:hidden',
            !value && placeholder && 'text-muted-foreground',
          )}
        >
          {value && icons?.[value] && (
            <Icon name={icons[value]} size={16} className="shrink-0 text-muted-foreground" />
          )}
          <span className="truncate">{selectedLabel || placeholder || ''}</span>
        </span>
        <Icon
          name={open ? 'chevron-up' : 'chevron-down'}
          size={14}
          className={cn('text-muted-foreground shrink-0 ml-2', mobileIcon && 'max-sm:hidden')}
        />
      </button>
      <Popover
        open={open}
        anchor={triggerRef}
        onClose={close}
        matchAnchorWidth
        // A searchable menu needs room for the search box even under a narrow trigger.
        minWidth={searchable ? 256 : undefined}
        className="overflow-hidden"
      >
        <div data-cs-drop="" className="flex min-h-0 flex-col">
          {(searchable || headerAction) && (
            <div className="flex items-center gap-2 border-b border-border p-2">
              {searchable && (
                <SearchField
                  autoFocus
                  value={query}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  onChange={(e) => setQuery(e.target.value)}
                  className="min-w-0 flex-1"
                />
              )}
              {typeof headerAction === 'function' ? headerAction(query, close) : headerAction}
            </div>
          )}
          <div className="overflow-y-auto max-h-[220px] py-1">
            {shown.length === 0 ? (
              <p className="px-3 py-2 text-xs text-muted-foreground italic">
                {q ? 'Sin resultados' : 'Sin opciones disponibles'}
              </p>
            ) : (
              shown.map((opt) => (
                <PopoverOption
                  key={opt.value}
                  selected={opt.value === value}
                  icon={icons?.[opt.value]}
                  sub={opt.sub}
                  onSelect={() => {
                    onChange(opt.value)
                    setOpen(false)
                  }}
                >
                  {opt.label}
                </PopoverOption>
              ))
            )}
          </div>
        </div>
      </Popover>
    </div>
  )

  if (!disabled) return control
  return (
    <Tooltip
      tip={disabledTip ?? 'Este campo no se puede editar.'}
      hoverOnly
      className="block w-full"
    >
      <div className="w-full">{control}</div>
    </Tooltip>
  )
}

// ── DatePickerInput ───────────────────────────────────────────────────────────
const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
]
const DAY_NAMES_ES = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sa', 'Do']

export function DatePickerInput({
  value,
  onChange,
  min,
  max,
  id,
  ariaLabel,
  disabled = false,
  invalid,
  className,
}: {
  value: string
  onChange: (v: string) => void
  min?: string
  max?: string
  id?: string
  ariaLabel?: string
  disabled?: boolean
  invalid?: boolean
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => setOpen(false), [])
  const parsed = value ? new Date(value + 'T12:00:00') : null
  const today = new Date()
  const maxDate = max ? new Date(max + 'T12:00:00') : null
  const minDate = min ? new Date(min + 'T00:00:00') : null
  const [viewYear, setViewYear] = useState(parsed?.getFullYear() ?? today.getFullYear())
  const [viewMonth, setViewMonth] = useState(parsed?.getMonth() ?? today.getMonth())

  const toggle = () => {
    if (disabled) return
    if (!open && parsed) {
      setViewYear(parsed.getFullYear())
      setViewMonth(parsed.getMonth())
    }
    setOpen((o) => !o)
  }

  const prevMonth = () =>
    viewMonth === 0 ? (setViewYear((y) => y - 1), setViewMonth(11)) : setViewMonth((m) => m - 1)
  const nextMonth = () =>
    viewMonth === 11 ? (setViewYear((y) => y + 1), setViewMonth(0)) : setViewMonth((m) => m + 1)

  const firstDow = (new Date(viewYear, viewMonth, 1).getDay() + 6) % 7
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
  const cells: (number | null)[] = [
    ...Array(firstDow).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ]

  const selectDay = (day: number) => {
    const mm = String(viewMonth + 1).padStart(2, '0')
    const dd = String(day).padStart(2, '0')
    onChange(`${viewYear}-${mm}-${dd}`)
    setOpen(false)
  }

  const isSelected = (day: number) =>
    parsed?.getFullYear() === viewYear &&
    parsed?.getMonth() === viewMonth &&
    parsed?.getDate() === day
  const isToday = (day: number) =>
    today.getFullYear() === viewYear && today.getMonth() === viewMonth && today.getDate() === day
  const isDisabled = (day: number) => {
    const d = new Date(viewYear, viewMonth, day, 12)
    return (!!maxDate && d > maxDate) || (!!minDate && d < minDate)
  }

  const display = parsed
    ? `${String(parsed.getDate()).padStart(2, '0')}/${String(parsed.getMonth() + 1).padStart(2, '0')}/${parsed.getFullYear()}`
    : ''

  return (
    <div className="relative">
      <button
        type="button"
        ref={triggerRef}
        id={id}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={invalid || undefined}
        data-dp-trigger=""
        disabled={disabled}
        onClick={toggle}
        className={cn(
          'w-full h-10 px-3 border border-border rounded-lg text-md bg-white text-left flex items-center gap-2',
          'transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring cursor-pointer',
          'disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground',
          open && 'border-primary ring-[3px] ring-ring',
          invalid &&
            'border-destructive shadow-[0_0_0_3px_var(--color-ring-error)] focus:ring-ring-error',
          FIELD_MOBILE,
          className,
        )}
      >
        <Icon name="calendar" size={16} className="text-muted-foreground shrink-0" />
        <span className={display ? 'text-foreground' : 'text-placeholder'}>
          {display || 'DD/MM/AAAA'}
        </span>
      </button>
      <Popover
        open={open}
        anchor={triggerRef}
        onClose={close}
        width={280}
        className="overflow-hidden rounded-xl"
      >
        <div data-dp-drop="">
          <div className="flex items-center justify-between px-3 py-2 border-b border-border">
            <IconButton variant="ghost" size="sm" aria-label="Mes anterior" onClick={prevMonth}>
              <Icon name="chevron-left" size={16} />
            </IconButton>
            <span className="text-sm font-semibold text-foreground select-none">
              {MONTH_NAMES_ES[viewMonth]} {viewYear}
            </span>
            <IconButton variant="ghost" size="sm" aria-label="Mes siguiente" onClick={nextMonth}>
              <Icon name="chevron-right" size={16} />
            </IconButton>
          </div>
          <div className="grid grid-cols-7 px-2 pt-2 pb-0.5">
            {DAY_NAMES_ES.map((d) => (
              <div
                key={d}
                className="text-center text-2xs font-semibold text-muted-foreground py-1 select-none"
              >
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 px-2 pb-2 gap-y-0.5">
            {cells.map((day, i) =>
              day === null ? (
                <div key={`e-${i}`} />
              ) : (
                <button
                  key={day}
                  type="button"
                  disabled={isDisabled(day)}
                  onMouseDown={() => !isDisabled(day) && selectDay(day)}
                  className={cn(
                    'size-8 mx-auto rounded-pill text-sm font-medium flex items-center justify-center transition-colors duration-[100ms] select-none',
                    isSelected(day) && 'bg-primary text-white',
                    !isSelected(day) &&
                      isToday(day) &&
                      'border border-primary text-primary font-semibold',
                    !isSelected(day) &&
                      !isToday(day) &&
                      !isDisabled(day) &&
                      'text-foreground hover:bg-muted cursor-pointer',
                    isDisabled(day) && 'text-muted-foreground/30 cursor-not-allowed',
                  )}
                >
                  {day}
                </button>
              ),
            )}
          </div>
        </div>
      </Popover>
    </div>
  )
}

// ── TimePickerInput ───────────────────────────────────────────────────────────
/** An HH:MM field: two scrolling columns (hours, minutes) in a `Popover`. */
export function TimePickerInput({
  value,
  onChange,
  max,
  invalid,
  className,
  ariaLabel,
}: {
  value: string
  onChange: (v: string) => void
  /** Latest time accepted (HH:MM), e.g. now for an event dated today. */
  max?: string
  invalid?: boolean
  className?: string
  ariaLabel?: string
}) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => setOpen(false), [])
  const hourRef = useRef<HTMLDivElement>(null)
  const minRef = useRef<HTMLDivElement>(null)

  const [selH, selM] = value ? value.split(':').map(Number) : [null, null]
  const maxH = max ? Number(max.split(':')[0]) : 23
  const maxM = max ? Number(max.split(':')[1]) : 59
  const isHourDisabled = (h: number) => max != null && h > maxH
  const isMinDisabled = (h: number | null, m: number) =>
    max != null && h != null && h === maxH && m > maxM

  useEffect(() => {
    if (!open) return
    hourRef.current?.querySelector<HTMLElement>(`[data-h="${selH}"]`)?.scrollIntoView?.({
      block: 'center',
    })
    minRef.current?.querySelector<HTMLElement>(`[data-m="${selM}"]`)?.scrollIntoView?.({
      block: 'center',
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const pick = (h: number | null, m: number | null) => {
    const newH = h ?? selH ?? 0
    const newM = m ?? selM ?? 0
    onChange(`${String(newH).padStart(2, '0')}:${String(newM).padStart(2, '0')}`)
  }

  const itemCls = (selected: boolean, disabled: boolean) =>
    cn(
      'w-full text-center text-xs py-1.5 rounded transition-colors duration-[80ms] select-none',
      selected && 'bg-primary text-primary-foreground font-semibold',
      !selected && !disabled && 'text-foreground hover:bg-muted cursor-pointer',
      disabled && 'text-muted-foreground/30 cursor-not-allowed',
    )

  return (
    <div className="relative">
      <button
        type="button"
        ref={triggerRef}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={invalid || undefined}
        data-tp-trigger=""
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'w-full h-10 px-3 border border-border rounded-lg text-md bg-white text-left flex items-center gap-2',
          'transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring cursor-pointer',
          open && 'border-primary ring-[3px] ring-ring',
          invalid &&
            'border-destructive shadow-[0_0_0_3px_var(--color-ring-error)] focus:ring-ring-error',
          FIELD_MOBILE,
          className,
        )}
      >
        <Icon name="clock" size={16} className="text-muted-foreground shrink-0" />
        <span className={value ? 'text-foreground' : 'text-placeholder'}>{value || 'HH:MM'}</span>
      </button>
      <Popover
        open={open}
        anchor={triggerRef}
        onClose={close}
        width={160}
        className="overflow-hidden rounded-xl"
      >
        <div data-tp-drop="">
          <div className="flex border-b border-border">
            <div className="flex-1 text-center text-2xs font-semibold text-muted-foreground py-1.5 border-r border-border select-none">
              HH
            </div>
            <div className="flex-1 text-center text-2xs font-semibold text-muted-foreground py-1.5 select-none">
              MM
            </div>
          </div>
          <div className="flex" style={{ height: 180 }}>
            <div ref={hourRef} className="flex-1 overflow-y-auto border-r border-border px-1 py-1">
              {Array.from({ length: 24 }, (_, h) => (
                <button
                  key={h}
                  type="button"
                  data-h={h}
                  disabled={isHourDisabled(h)}
                  onMouseDown={() => !isHourDisabled(h) && pick(h, null)}
                  className={itemCls(selH === h, isHourDisabled(h))}
                >
                  {String(h).padStart(2, '0')}
                </button>
              ))}
            </div>
            <div ref={minRef} className="flex-1 overflow-y-auto px-1 py-1">
              {Array.from({ length: 60 }, (_, m) => (
                <button
                  key={m}
                  type="button"
                  data-m={m}
                  disabled={isMinDisabled(selH, m)}
                  onMouseDown={() => !isMinDisabled(selH, m) && pick(null, m)}
                  className={itemCls(selM === m, isMinDisabled(selH, m))}
                >
                  {String(m).padStart(2, '0')}
                </button>
              ))}
            </div>
          </div>
        </div>
      </Popover>
    </div>
  )
}
