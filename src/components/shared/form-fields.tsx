import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '@/components/ui/icon'
import { IconButton } from '@/components/ui/icon-button'
import { cn } from '@/lib/utils'

/** Mobile: inputs are 48px high with a 12px radius. */
export const INPUT_MOBILE = 'max-md:h-12 max-md:rounded-xl max-md:text-base'
export const FIELD_MOBILE = `${INPUT_MOBILE} max-md:px-3.5`

// ── CustomSelect ─────────────────────────────────────────────────────────────
export function CustomSelect({
  value,
  options,
  onChange,
  placeholder,
  id,
  className,
  disabled,
  ariaLabel,
  invalid,
  icons,
}: {
  value: string
  options: readonly string[]
  onChange: (v: string) => void
  placeholder?: string
  id?: string
  /** Height and radius of the trigger, to match the inputs around it. */
  className?: string
  disabled?: boolean
  ariaLabel?: string
  invalid?: boolean
  /** Lucide icon name drawn before each option (keyed by option), in the menu and the trigger. */
  icons?: Readonly<Record<string, string>>
}) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)

  const openMenu = () => {
    setRect(triggerRef.current?.getBoundingClientRect() ?? null)
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (
        !(e.target as Element)?.closest('[data-cs-drop]') &&
        !(e.target as Element)?.closest('[data-cs-trigger]')
      )
        setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  return (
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
        onClick={open ? () => setOpen(false) : openMenu}
        className={cn(
          'w-full h-10 px-3 border border-border rounded-lg text-md text-foreground bg-white text-left flex items-center justify-between',
          'transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring cursor-pointer',
          'disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground',
          open && 'border-primary ring-[3px] ring-ring',
          invalid && 'border-destructive',
          FIELD_MOBILE,
          className,
        )}
      >
        <span
          className={cn(
            'flex min-w-0 items-center gap-2',
            !value && placeholder && 'text-muted-foreground',
          )}
        >
          {value && icons?.[value] && (
            <Icon name={icons[value]} size={16} className="shrink-0 text-muted-foreground" />
          )}
          <span className="truncate">{value || placeholder || ''}</span>
        </span>
        <Icon
          name={open ? 'chevron-up' : 'chevron-down'}
          size={14}
          className="text-muted-foreground shrink-0 ml-2"
        />
      </button>
      {open &&
        rect &&
        createPortal(
          <div
            data-cs-drop=""
            style={{
              position: 'fixed',
              top: rect.bottom + 4,
              left: rect.left,
              width: rect.width,
              zIndex: 9999,
            }}
            className="bg-white border border-border rounded-lg shadow-lg overflow-hidden animate-tc-fade-up"
          >
            <div className="overflow-y-auto max-h-[220px] py-1">
              {options.length === 0 ? (
                <p className="px-3 py-2 text-xs text-muted-foreground italic">
                  Sin opciones disponibles
                </p>
              ) : (
                options.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onMouseDown={() => {
                      onChange(opt)
                      setOpen(false)
                    }}
                    className={cn(
                      'w-full text-left px-3 py-2 text-md flex items-center gap-2 transition-colors duration-[100ms] cursor-pointer',
                      opt === value
                        ? 'bg-primary-50 text-primary font-semibold'
                        : 'text-foreground hover:bg-muted',
                    )}
                  >
                    <span className="w-[14px] shrink-0">
                      {opt === value && <Icon name="check" size={13} className="text-primary" />}
                    </span>
                    {icons?.[opt] && <Icon name={icons[opt]} size={16} className="shrink-0" />}
                    {opt}
                  </button>
                ))
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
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
}: {
  value: string
  onChange: (v: string) => void
  min?: string
  max?: string
  id?: string
  ariaLabel?: string
}) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const parsed = value ? new Date(value + 'T12:00:00') : null
  const today = new Date()
  const maxDate = max ? new Date(max + 'T12:00:00') : null
  const minDate = min ? new Date(min + 'T00:00:00') : null
  const [viewYear, setViewYear] = useState(parsed?.getFullYear() ?? today.getFullYear())
  const [viewMonth, setViewMonth] = useState(parsed?.getMonth() ?? today.getMonth())

  const openPicker = () => {
    setRect(triggerRef.current?.getBoundingClientRect() ?? null)
    if (parsed) {
      setViewYear(parsed.getFullYear())
      setViewMonth(parsed.getMonth())
    }
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (
        !(e.target as Element)?.closest('[data-dp-drop]') &&
        !(e.target as Element)?.closest('[data-dp-trigger]')
      )
        setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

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
        data-dp-trigger=""
        onClick={open ? () => setOpen(false) : openPicker}
        className={cn(
          'w-full h-10 px-3 border border-border rounded-lg text-md bg-white text-left flex items-center gap-2',
          'transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring cursor-pointer',
          open && 'border-primary ring-[3px] ring-ring',
          FIELD_MOBILE,
        )}
      >
        <Icon name="calendar" size={16} className="text-muted-foreground shrink-0" />
        <span className={display ? 'text-foreground' : 'text-placeholder'}>
          {display || 'DD/MM/AAAA'}
        </span>
      </button>
      {open &&
        rect &&
        createPortal(
          <div
            data-dp-drop=""
            style={{
              position: 'fixed',
              top: rect.bottom + 4,
              left: rect.left,
              width: 280,
              zIndex: 9999,
            }}
            className="bg-white border border-border rounded-xl shadow-lg overflow-hidden animate-tc-fade-up"
          >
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
          </div>,
          document.body,
        )}
    </div>
  )
}
