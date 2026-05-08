import { cn } from '@/lib/utils'

interface Props {
  total:      number
  pageSize:   number
  page:       number
  onPage:     (p: number) => void
  onPageSize: (s: number) => void
}

const PAGE_SIZES = [10, 25, 50, 100]

export function Pagination({ total, pageSize, page, onPage, onPageSize }: Props) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const from = Math.min((page - 1) * pageSize + 1, total)
  const to   = Math.min(page * pageSize, total)

  const btn = (label: string, target: number, disabled: boolean) => (
    <button
      key={label}
      onClick={() => onPage(target)}
      disabled={disabled}
      className={cn(
        'w-8 h-8 rounded-md text-xs font-semibold inline-flex items-center justify-center',
        'transition-colors duration-[120ms] cursor-pointer',
        disabled
          ? 'text-muted-foreground/40 cursor-not-allowed'
          : 'text-foreground hover:bg-muted',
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
    <div className="flex items-center justify-between gap-4 px-5 py-3.5
                    border-t border-border bg-muted text-xs text-muted-foreground
                    flex-wrap">
      {/* Page size */}
      <div className="flex items-center gap-2">
        <span>Mostrar</span>
        <select
          value={pageSize}
          onChange={e => { onPageSize(Number(e.target.value)); onPage(1) }}
          className="h-7 px-2 rounded-md border border-border bg-card text-xs
                     text-foreground cursor-pointer focus:outline-none
                     focus:border-primary"
        >
          {PAGE_SIZES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <span>por página</span>
      </div>

      {/* Navigation */}
      <div className="flex items-center gap-0.5">
        {btn('«', 1, page === 1)}
        {btn('‹', page - 1, page === 1)}
        {page > 2 && <span className="px-1 text-muted-foreground/50">…</span>}
        {pages.map(p => (
          <button
            key={p}
            onClick={() => onPage(p)}
            className={cn(
              'w-8 h-8 rounded-md text-xs font-semibold inline-flex items-center justify-center',
              'transition-colors duration-[120ms] cursor-pointer',
              p === page
                ? 'bg-primary text-white'
                : 'text-foreground hover:bg-muted',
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
      <span>
        {total === 0 ? 'Sin resultados' : `${from}–${to} de ${total}`}
      </span>
    </div>
  )
}
