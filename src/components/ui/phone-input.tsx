import { Check, ChevronDown, Search } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { Flag } from '@/components/ui/flag'
import { countryByDial, searchCountries } from '@/lib/countries'
import type { Country } from '@/lib/countries'
import { joinPhone, splitPhone } from '@/lib/phone'
import { cn } from '@/lib/utils'

export type PhoneInputProps = {
  /** `+57 3001234567`, an old number without dial code, or empty. */
  value: string
  onChange: (value: string) => void
  id?: string
  disabled?: boolean
  invalid?: boolean
  /** Height and radius of the trigger and the number field (they match the sibling inputs). */
  className?: string
  placeholder?: string
  'aria-describedby'?: string
}

const MENU_WIDTH = 288

/**
 * Phone field: a country selector (flag and dial code, with a search box) next to the national
 * number. It reads and writes the single string the backend takes, `+<dial> <number>`.
 *
 * The country the user picked is kept here even while the number is empty, since an empty
 * number has no dial code to carry it. An old number with no dial code is shown as a number of
 * the default country and is not rewritten until the user edits it.
 */
export function PhoneInput({
  value,
  onChange,
  id,
  disabled,
  invalid,
  className,
  placeholder,
  'aria-describedby': describedBy,
}: PhoneInputProps) {
  const parts = useMemo(() => splitPhone(value), [value])
  const [dial, setDial] = useState(parts.dial)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const listId = useId()

  // A value that arrives from outside (Google's phone, the loaded profile) brings its own code.
  useEffect(() => {
    if (parts.national) setDial(parts.dial)
  }, [parts.dial, parts.national])

  const country: Country = countryByDial(dial) ?? searchCountries('')[0]
  const matches = useMemo(() => searchCountries(query), [query])

  useEffect(() => {
    if (!open) return
    const close = (e: Event) => {
      const t = e.target as Element | null
      if (!t?.closest('[data-phone-menu]') && !t?.closest('[data-phone-trigger]')) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])

  useEffect(() => {
    if (open) searchRef.current?.focus()
  }, [open])

  const openMenu = () => {
    setRect(triggerRef.current?.getBoundingClientRect() ?? null)
    setQuery('')
    setActive(
      Math.max(
        0,
        searchCountries('').findIndex((x) => x.iso === country.iso),
      ),
    )
    setOpen(true)
  }

  const closeMenu = () => {
    setOpen(false)
    triggerRef.current?.focus()
  }

  const pick = (next: Country) => {
    setDial(next.dial)
    onChange(joinPhone(next.dial, parts.national))
    closeMenu()
  }

  const onNumber = (raw: string) => {
    // A full number pasted with its plus brings its own country.
    if (raw.trim().startsWith('+')) {
      const pasted = splitPhone(raw)
      setDial(pasted.dial)
      onChange(joinPhone(pasted.dial, pasted.national.slice(0, 15)))
      return
    }
    const national = raw.replace(/\D/g, '').slice(0, country.max)
    onChange(joinPhone(dial, national))
  }

  const onSearchKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((i) => Math.min(i + 1, matches.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const chosen = matches[active]
      if (chosen) pick(chosen)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      closeMenu()
    }
  }

  const width = rect ? Math.min(MENU_WIDTH, window.innerWidth - 16) : MENU_WIDTH
  const left = rect ? Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)) : 0

  return (
    <div className="flex items-stretch gap-2">
      <button
        type="button"
        ref={triggerRef}
        data-phone-trigger=""
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`Código de país: ${country.name} +${country.dial}`}
        onClick={open ? () => setOpen(false) : openMenu}
        className={cn(
          'flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-white px-2.5 text-md text-foreground',
          'transition-[border-color,box-shadow] duration-[120ms]',
          'focus:border-primary focus:outline-none focus:ring-[3px] focus:ring-ring',
          'disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground',
          open && 'border-primary ring-[3px] ring-ring',
          invalid && 'border-destructive',
          className,
        )}
      >
        <Flag iso={country.iso} />
        <span className="tabular-nums">+{country.dial}</span>
        <ChevronDown size={14} className="text-muted-foreground" aria-hidden />
      </button>
      <input
        id={id}
        type="tel"
        inputMode="numeric"
        autoComplete="tel-national"
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        placeholder={placeholder ?? (country.iso === 'CO' ? '300 000 0000' : 'Número')}
        value={parts.national}
        onChange={(e) => onNumber(e.target.value)}
        className={cn(
          'min-w-0 flex-1 rounded-lg border border-border bg-white px-3 text-md font-medium text-foreground',
          'placeholder:text-placeholder placeholder:font-normal',
          'transition-[border-color,box-shadow] duration-[120ms]',
          'focus:border-primary focus:outline-none focus:ring-[3px] focus:ring-ring',
          'disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground',
          invalid && 'border-destructive',
          className,
        )}
      />
      {open &&
        rect &&
        createPortal(
          <div
            data-phone-menu=""
            style={{
              position: 'fixed',
              top: Math.min(rect.bottom + 4, window.innerHeight - 280),
              left,
              width,
              zIndex: 9999,
            }}
            className="animate-tc-fade-up overflow-hidden rounded-lg border border-border bg-white shadow-lg"
          >
            <div className="relative border-b border-border p-2">
              <Search
                size={14}
                aria-hidden
                className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <input
                ref={searchRef}
                type="text"
                role="combobox"
                aria-expanded="true"
                aria-controls={listId}
                aria-activedescendant={
                  matches[active] ? `${listId}-${matches[active].iso}` : undefined
                }
                aria-label="Buscar país o código"
                placeholder="Buscar país o código"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setActive(0)
                }}
                onKeyDown={onSearchKey}
                className="h-9 w-full rounded-md border border-border bg-white pl-8 pr-2 text-md focus:border-primary focus:outline-none focus:ring-[3px] focus:ring-ring max-md:h-11 max-md:text-base"
              />
            </div>
            <ul
              id={listId}
              role="listbox"
              aria-label="Países"
              className="max-h-[232px] overflow-y-auto py-1"
            >
              {matches.length === 0 ? (
                <li className="px-3 py-2 text-xs italic text-muted-foreground">Sin resultados</li>
              ) : (
                matches.map((opt, i) => (
                  <li
                    key={opt.iso}
                    id={`${listId}-${opt.iso}`}
                    role="option"
                    aria-selected={opt.iso === country.iso}
                    onPointerDown={(e) => {
                      e.preventDefault()
                      pick(opt)
                    }}
                    onMouseEnter={() => setActive(i)}
                    className={cn(
                      'flex cursor-pointer items-center gap-2.5 px-3 py-2 text-md max-md:py-3',
                      i === active ? 'bg-muted' : '',
                      opt.iso === country.iso ? 'font-semibold text-primary' : 'text-foreground',
                    )}
                  >
                    <Flag iso={opt.iso} />
                    <span className="min-w-0 flex-1 truncate">{opt.name}</span>
                    <span className="tabular-nums text-muted-foreground">+{opt.dial}</span>
                    {opt.iso === country.iso && (
                      <Check size={13} className="text-primary" aria-hidden />
                    )}
                  </li>
                ))
              )}
            </ul>
          </div>,
          document.body,
        )}
    </div>
  )
}
