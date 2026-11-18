import { cn } from '@/lib/utils'

/**
 * The colour mark of a chart series: a small square in a legend, a dot in a tooltip.
 * The colour is a runtime value (the chart palette), so it goes in `style`.
 */
export function Swatch({
  color,
  shape = 'square',
  className,
}: {
  color: string
  shape?: 'square' | 'dot'
  className?: string
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block shrink-0',
        shape === 'square' ? 'size-2.5 rounded-xs' : 'size-2 rounded-full',
        className,
      )}
      style={{ background: color }}
    />
  )
}
