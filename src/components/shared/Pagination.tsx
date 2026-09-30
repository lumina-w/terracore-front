import { useState, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { Button } from '@/components/ui/button'
import { IconButton } from '@/components/ui/icon-button'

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
          'h-8 px-2.5 border border-border rounded-md text-sm text-foreground bg-white',
          'flex items-center gap-1.5 transition-[border-color,box-shadow] duration-[120ms]',
          'focus:outline-none focus:border-primary cursor-pointer',
          open && 'border-primary ring-[3px] ring-ring',
        )}
      >
        <span>{value}</span>
        <Icon
          name={open ? 'chevron-up' : 'chevron-down'}
          size={12}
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
            className="bg-white border border-border rounded-lg shadow-lg overflow-hidden animate-tc-fade-up py-1"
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
                  'w-full text-left px-3 py-1.5 text-sm flex items-center gap-2',
                  'transition-colors duration-[100ms]',
                  s === value
                    ? 'bg-primary-50 text-primary font-semibold'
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

  const pages: number[] = []
  const delta = 1
  for (let i = Math.max(1, page - delta); i <= Math.min(totalPages, page + delta); i++) {
    pages.push(i)
  }

  return (
    <div
      className="flex flex-col items-center gap-3 border-t border-border bg-white px-5 py-3 text-sm
                    text-muted-foreground md:flex-row md:justify-between md:gap-4"
    >
      {/* Info + page size */}
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
        <span>{total === 0 ? 'Sin resultados' : `Mostrando ${from}–${to} de ${total}`}</span>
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
      </div>

      {/* Navigation */}
      <div className="flex items-center gap-1">
        <IconButton
          variant="ghost"
          size="sm"
          aria-label="Primera página"
          disabled={page === 1}
          onClick={() => onPage(1)}
        >
          <Icon name="chevrons-left" size={14} />
        </IconButton>
        <Button
          variant="secondary"
          size="sm"
          iconLeft={<Icon name="chevron-left" size={14} />}
          disabled={page === 1}
          onClick={() => onPage(page - 1)}
          aria-label="Página anterior"
        >
          <span className="max-md:hidden">Anterior</span>
        </Button>
        {page > 2 && <span className="px-1 text-muted-foreground/50">…</span>}
        {pages.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onPage(p)}
            aria-current={p === page ? 'page' : undefined}
            className={cn(
              'inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-sm font-semibold tabular-nums',
              'transition-colors duration-[120ms]',
              p === page ? 'bg-primary text-white' : 'text-foreground hover:bg-muted',
            )}
          >
            {p}
          </button>
        ))}
        {page < totalPages - 1 && <span className="px-1 text-muted-foreground/50">…</span>}
        <Button
          variant="secondary"
          size="sm"
          iconRight={<Icon name="chevron-right" size={14} />}
          disabled={page === totalPages}
          onClick={() => onPage(page + 1)}
          aria-label="Página siguiente"
        >
          <span className="max-md:hidden">Siguiente</span>
        </Button>
        <IconButton
          variant="ghost"
          size="sm"
          aria-label="Última página"
          disabled={page === totalPages}
          onClick={() => onPage(totalPages)}
        >
          <Icon name="chevrons-right" size={14} />
        </IconButton>
      </div>
    </div>
  )
}
