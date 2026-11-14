import { cn } from '@/lib/utils'

/** A gray placeholder block with a light sweep, standing in for content that is loading. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn('tc-skeleton rounded-md', className)} />
}

/**
 * The wrapper every loading placeholder sits in: announces `label` to screen
 * readers (the visible part is only gray blocks) and marks itself busy.
 */
export function SkeletonStatus({
  label,
  className,
  children,
}: {
  label: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  )
}

/** Rows of a list or a table: an avatar-sized block and two lines of text each. */
export function ListSkeleton({
  rows = 5,
  label = 'Cargando…',
  className,
}: {
  rows?: number
  label?: string
  className?: string
}) {
  return (
    <SkeletonStatus label={label} className={cn('flex flex-col', className)}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 border-b border-border py-3 last:border-0">
          <Skeleton className="size-9 shrink-0 rounded-lg" />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Skeleton className={cn('h-3.5', i % 2 ? 'w-2/5' : 'w-1/2')} />
            <Skeleton className={cn('h-3', i % 2 ? 'w-1/4' : 'w-1/3')} />
          </div>
          <Skeleton className="h-6 w-16 shrink-0 rounded-pill max-md:hidden" />
        </div>
      ))}
    </SkeletonStatus>
  )
}

function TableBlocks({
  rows,
  columns,
  className,
}: {
  rows: number
  columns: number
  className?: string
}) {
  return (
    <div className={cn('overflow-hidden rounded-xl border border-border bg-card', className)}>
      <div className="flex gap-4 border-b border-border bg-muted/40 px-4 py-3">
        {Array.from({ length: columns }, (_, c) => (
          <Skeleton key={c} className="h-3 flex-1" />
        ))}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div
          key={r}
          className="flex items-center gap-4 border-b border-border px-4 py-3.5 last:border-0"
        >
          {Array.from({ length: columns }, (_, c) => (
            <Skeleton key={c} className={cn('h-3.5 flex-1', c === 0 && 'max-w-[40%]')} />
          ))}
        </div>
      ))}
    </div>
  )
}

/** A table card: a header bar and `rows` rows of cells. */
export function TableSkeleton({
  rows = 6,
  columns = 5,
  label = 'Cargando…',
  className,
}: {
  rows?: number
  columns?: number
  label?: string
  className?: string
}) {
  return (
    <SkeletonStatus label={label}>
      <TableBlocks rows={rows} columns={columns} className={className} />
    </SkeletonStatus>
  )
}

/** A bar chart loading: a row of bars of uneven height along the baseline. */
export function ChartSkeleton({
  label = 'Cargando gráfico…',
  className,
}: {
  label?: string
  className?: string
}) {
  return (
    <SkeletonStatus label={label} className={cn('flex h-75 items-end gap-2 px-5 py-4', className)}>
      {['h-20', 'h-30', 'h-15', 'h-35', 'h-22', 'h-28'].map((h) => (
        <Skeleton key={h} className={cn('flex-1 rounded-b-none rounded-t-lg', h)} />
      ))}
    </SkeletonStatus>
  )
}

/** A whole page loading: title, a row of summary cards and a table. */
export function PageSkeleton({
  label = 'Cargando…',
  cards = 4,
  className,
}: {
  label?: string
  cards?: number
  className?: string
}) {
  return (
    <SkeletonStatus
      label={label}
      className={cn('flex flex-col gap-4 p-4 md:p-6 lg:gap-6 lg:p-8', className)}
    >
      <div className="flex flex-col gap-2">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-7 w-56" />
      </div>
      {cards > 0 && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: cards }, (_, i) => (
            <div
              key={i}
              className={cn(
                'flex flex-col gap-3 rounded-xl border border-border bg-card p-4',
                i >= 2 && 'max-md:hidden',
              )}
            >
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-7 w-16" />
              <Skeleton className="h-2.5 w-28" />
            </div>
          ))}
        </div>
      )}
      <TableBlocks rows={6} columns={5} />
    </SkeletonStatus>
  )
}
