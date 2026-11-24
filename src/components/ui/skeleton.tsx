import { createContext, useContext, useEffect, useState } from 'react'
import { PageLoader } from '@/components/shared/PageLoader'
import { cn } from '@/lib/utils'

const InitialSkeletonContext = createContext(false)

/**
 * Enables the mount skeleton for the shared visual primitives. It deliberately
 * lives at the application boundary so individual feature modules do not need
 * to repeat loading state just to avoid a flash of already-available content.
 */
export function InitialSkeletonProvider({ children }: { children: React.ReactNode }) {
  return <InitialSkeletonContext.Provider value>{children}</InitialSkeletonContext.Provider>
}

/** Shows a component-shaped skeleton briefly every time that component mounts. */
// eslint-disable-next-line react-refresh/only-export-components
export function useInitialSkeleton(duration = 320) {
  const enabled = useContext(InitialSkeletonContext)
  const [visible, setVisible] = useState(enabled)

  useEffect(() => {
    if (!enabled) return
    const timer = window.setTimeout(() => setVisible(false), duration)
    return () => window.clearTimeout(timer)
  }, [duration, enabled])

  return visible
}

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

/** A ring chart loading: a neutral ring and short legend rows. */
export function DonutSkeleton({
  label = 'Cargando gráfico…',
  className,
}: {
  label?: string
  className?: string
}) {
  return (
    <SkeletonStatus
      label={label}
      className={cn('flex flex-1 flex-col items-center gap-5 px-6 py-6 @lg:flex-row', className)}
    >
      <Skeleton className="size-44 shrink-0 rounded-full" />
      <div className="flex w-full flex-col gap-3">
        {[1, 2, 3].map((row) => (
          <div key={row} className="flex items-center gap-2">
            <Skeleton className="size-3 rounded-full" />
            <Skeleton className="h-3 flex-1" />
            <Skeleton className="h-3 w-10" />
          </div>
        ))}
      </div>
    </SkeletonStatus>
  )
}

/** A whole page loading: renders the single inline spinner inside the right container. */
export function PageSkeleton({
  label = 'Cargando…',
  className,
}: {
  label?: string
  cards?: number
  className?: string
}) {
  return (
    <SkeletonStatus label={label} className={className}>
      <PageLoader visible inline />
    </SkeletonStatus>
  )
}
