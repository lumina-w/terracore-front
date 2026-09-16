import { useState, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'

interface Props {
  total: number
  pageSize: number
  page: number
  onPage: (p: number) => void
  onPageSize: (s: number) => void
}

const PAGE_SIZES = [10, 25, 50, 100]

function PageSizeSelect({ value, onChange }: { value: number; onChange: (s: number) => void }) {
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
        !(e.target as Element)?.closest('[data-ps-drop]') &&
        !(e.target as Element)?.closest('[data-ps-trigger]')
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
        data-ps-trigger=""
        onClick={open ? () => setOpen(false) : openMenu}
        className={cn(
          'h-7 px-2.5 border border-border rounded-md text-xs text-foreground bg-card',
          'flex items-center gap-1.5 transition-[border-color,box-shadow] duration-[120ms]',
          'focus:outline-none focus:border-primary cursor-pointer',
          open && 'border-primary ring-[3px] ring-ring',
        )}
      >
        <span>{value}</span>
        <Icon
          name={open ? 'chevron-up' : 'chevron-down'}
          size={11}
          className="text-muted-foreground shrink-0"
        />
      </button>
      {open &&
        rect &&
        createPortal(
          <div
            data-ps-drop=""
            style={{
              position: 'fixed',
              bottom: window.innerHeight - rect.top + 4,
              left: rect.left,
              minWidth: rect.width,
              zIndex: 9999,
            }}
            className="bg-card border border-border rounded-lg shadow-xl overflow-hidden animate-tc-fade-up py-1"
          >
            {PAGE_SIZES.map((s) => (
              <button
                key={s}
                type="button"
                onMouseDown={() => {
                  onChange(s)
                  setOpen(false)
                }}
                className={cn(
                  'w-full text-left px-3 py-1.5 text-xs flex items-center gap-2',
                  'transition-colors duration-[100ms]',
                  s === value
                    ? 'bg-primary/10 text-primary font-semibold'
                    : 'text-foreground hover:bg-muted',
                )}
              >
                <span className="w-3.5 shrink-0">
                  {s === value && <Icon name="check" size={11} className="text-primary" />}
                </span>
                {s}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </div>
  )
}

export function Pagination({ total, pageSize, page, onPage, onPageSize }: Props) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const from = Math.min((page - 1) * pageSize + 1, total)
  const to = Math.min(page * pageSize, total)

  const btn = (label: string, target: number, disabled: boolean) => (
    <button
      key={label}
      onClick={() => onPage(target)}
      disabled={disabled}
      className={cn(
        'w-8 h-8 rounded-md text-xs font-semibold inline-flex items-center justify-center',
        'transition-colors duration-[120ms] cursor-pointer',
        disabled ? 'text-muted-foreground/40 cursor-not-allowed' : 'text-foreground hover:bg-muted',
      )}
    >
      {label}
    </button>
  )

  const pages: number[] = []
  const delta = 1
  for (let i = Math.max(1, page - delta); i <= Math.min(totalPages, page + delta); i++) {
    pages.push(i)
  }

  return (
    <div
      className="flex flex-col items-center gap-3 px-5 py-3.5
                    border-t border-border bg-muted text-xs text-muted-foreground
                    sm:flex-row sm:justify-between sm:gap-4"
    >
      {/* Page size */}
      <div className="flex items-center gap-2">
        <span>Mostrar</span>
        <PageSizeSelect
          value={pageSize}
          onChange={(s) => {
            onPageSize(s)
            onPage(1)
          }}
        />
        <span>por página</span>
      </div>

      {/* Navigation */}
      <div className="flex items-center gap-0.5">
        {btn('«', 1, page === 1)}
        {btn('‹', page - 1, page === 1)}
        {page > 2 && <span className="px-1 text-muted-foreground/50">…</span>}
        {pages.map((p) => (
          <button
            key={p}
            onClick={() => onPage(p)}
            className={cn(
              'w-8 h-8 rounded-md text-xs font-semibold inline-flex items-center justify-center',
              'transition-colors duration-[120ms] cursor-pointer',
              p === page ? 'bg-primary text-white' : 'text-foreground hover:bg-muted',
            )}
          >
            {p}
          </button>
        ))}
        {page < totalPages - 1 && <span className="px-1 text-muted-foreground/50">…</span>}
        {btn('›', page + 1, page === totalPages)}
        {btn('»', totalPages, page === totalPages)}
      </div>

      {/* Info */}
      <span>{total === 0 ? 'Sin resultados' : `${from}–${to} de ${total}`}</span>
    </div>
  )
}
