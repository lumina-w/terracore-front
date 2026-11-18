import { cn } from '@/lib/utils'

/** A horizontal rule, optionally with a short label in the middle ("o continúa con"). */
export function Divider({ label, className }: { label?: string; className?: string }) {
  if (!label) return <hr className={cn('my-5 border-0 border-t border-border', className)} />
  return (
    <div role="separator" className={cn('my-5 flex items-center gap-3.5', className)}>
      <span className="h-px flex-1 bg-border" />
      <span className="text-2xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        {label}
      </span>
      <span className="h-px flex-1 bg-border" />
    </div>
  )
}
