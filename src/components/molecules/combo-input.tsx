import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { INPUT_MOBILE } from '@/components/shared/form-fields'
import { Icon } from '@/components/ui/icon'
import { cn } from '@/lib/utils'

const FIELD_MOBILE = `${INPUT_MOBILE} max-md:px-3.5`

/**
 * Free text with suggestions: the dropdown lists the values already in use
 * (Ubicación of animals and crops), and anything else can still be typed.
 */
export function ComboInput({
  value,
  options,
  onChange,
  placeholder,
  id,
}: {
  value: string
  options: string[]
  onChange: (v: string) => void
  placeholder?: string
  id?: string
}) {
  const [open, setOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)

  const filtered = options.filter(
    (o) => !value.trim() || o.toLowerCase().includes(value.trim().toLowerCase()),
  )

  const openDrop = () => {
    setRect(
      inputRef.current?.closest<HTMLDivElement>('[data-combo-wrap]')?.getBoundingClientRect() ??
        null,
    )
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (
        !(e.target as Element)?.closest('[data-combo-drop]') &&
        !(e.target as Element)?.closest('[data-combo-wrap]')
      )
        setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const baseCls =
    'w-full h-10 px-3 border border-border rounded-lg text-md text-foreground bg-white placeholder:text-placeholder transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring'

  return (
    <div className="relative" data-combo-wrap="">
      <input
        ref={inputRef}
        id={id}
        className={cn(baseCls, 'pr-9', FIELD_MOBILE)}
        value={value}
        placeholder={placeholder}
        onChange={(e) => {
          onChange(e.target.value)
          setOpen(true)
        }}
        onFocus={openDrop}
      />
      <button
        ref={btnRef}
        type="button"
        data-combo-wrap=""
        onClick={() => (open ? setOpen(false) : openDrop())}
        aria-label="Ver opciones"
        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground cursor-pointer"
      >
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={14} />
      </button>
      {open &&
        rect &&
        filtered.length > 0 &&
        createPortal(
          <div
            data-combo-drop=""
            style={{
              position: 'fixed',
              top: rect.bottom + 4,
              left: rect.left,
              width: rect.width,
              zIndex: 9999,
            }}
            className="bg-white border border-border rounded-lg shadow-lg overflow-hidden animate-tc-fade-up"
          >
            <div className="overflow-y-auto max-h-[200px] py-1">
              {filtered.map((opt) => (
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
                  {opt}
                </button>
              ))}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
