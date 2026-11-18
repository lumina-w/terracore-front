import { useCallback, useState, useRef } from 'react'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { Popover, PopoverOption } from '@/components/ui/popover'
import { Button } from '@/components/ui/button'
import { IconButton } from '@/components/ui/icon-button'

export interface PaginationProps {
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
  const close = useCallback(() => setOpen(false), [])

  return (
    <div className="relative">
      <button
        type="button"
        ref={triggerRef}
        data-ps-trigger=""
        aria-label="Filas por página"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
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
      <Popover
        open={open}
        anchor={triggerRef}
        onClose={close}
        side="top"
        matchAnchorWidth
        className="py-1"
      >
        <div data-ps-drop="">
          {PAGE_SIZES.map((s) => (
            <PopoverOption
              key={s}
              size="sm"
              selected={s === value}
              onSelect={() => {
                onChange(s)
                setOpen(false)
              }}
            >
              {s}
            </PopoverOption>
          ))}
        </div>
      </Popover>
    </div>
  )
}

export function Pagination({ total, pageSize, page, onPage, onPageSize }: PaginationProps) {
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
          variant="outline"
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
          variant="outline"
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
