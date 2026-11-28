import { useState, type ReactNode } from 'react'
import { ChartLegend } from '@/components/molecules/chart-legend'
import { DonutPlaceholder } from '@/components/molecules/chart-placeholders'
import { EmptyState } from '@/components/molecules/empty-state'
import { capitalize, chartColor } from '@/lib/chartColors'
import { cn } from '@/lib/utils'
import { DonutSkeleton, useInitialSkeleton } from '@/components/ui/skeleton'

export interface DonutChartSlice {
  name: string
  value: number
  /** Its own colour (a product type); otherwise the next one of the chart palette. */
  color?: string
  /** The legend figure, when it is not the slice value (what the batches produced). */
  detail?: ReactNode
  /** Opens a list filtered to the slice; the legend entry becomes a link. */
  onSelect?: () => void
  /** Accessible name of that link. */
  selectLabel?: string
}

/**
 * The ring geometry, in viewBox units. `large` scales the viewBox with the rendered
 * width, so the ring grows while the text in the middle keeps its size.
 */
const GEOMETRY = {
  default: { size: 168, ring: 'w-44 @lg:w-48' },
  large: { size: 230, ring: 'w-60 max-w-full @lg:w-64' },
  dashboard: { size: 168, ring: 'w-44 @lg:w-full' },
} as const

/** The ring of one slice, from `startA` to `endA` (radians), in a viewBox of `size`. */
function arc(startA: number, endA: number, size: number): string {
  const C = size / 2
  const R = (74 / 168) * size
  const R2 = (52 / 168) * size
  // An SVG arc whose start and end points coincide draws nothing, so a single
  // slice of 100% is drawn as two half rings.
  if (endA - startA >= Math.PI * 2 - 1e-6) {
    const pt = (rad: number, a: number) => `${C + rad * Math.cos(a)} ${C + rad * Math.sin(a)}`
    const mid = startA + Math.PI
    return (
      `M ${pt(R, startA)} A ${R} ${R} 0 1 1 ${pt(R, mid)} A ${R} ${R} 0 1 1 ${pt(R, startA)} Z ` +
      `M ${pt(R2, startA)} A ${R2} ${R2} 0 1 0 ${pt(R2, mid)} A ${R2} ${R2} 0 1 0 ${pt(R2, startA)} Z`
    )
  }
  const [x1, y1] = [C + R * Math.cos(startA), C + R * Math.sin(startA)]
  const [x2, y2] = [C + R * Math.cos(endA), C + R * Math.sin(endA)]
  const [x3, y3] = [C + R2 * Math.cos(endA), C + R2 * Math.sin(endA)]
  const [x4, y4] = [C + R2 * Math.cos(startA), C + R2 * Math.sin(startA)]
  const large = endA - startA > Math.PI ? 1 : 0
  return `M ${x1} ${y1} A ${R} ${R} 0 ${large} 1 ${x2} ${y2} L ${x3} ${y3} A ${R2} ${R2} 0 ${large} 0 ${x4} ${y4} Z`
}

/**
 * A donut with its legend beside it, for a breakdown of a whole (the herd, the
 * crops). Hovering a slice or its legend entry fades the others and puts its
 * figure in the middle; otherwise the middle shows `total` over `totalLabel`.
 */
export function DonutChart({
  slices,
  total,
  totalLabel,
  formatValue = (n) => n,
  formatCenter = formatValue,
  emptyIcon = 'pie-chart',
  emptyTitle = 'Sin datos en este período',
  emptyDescription = 'Cuando haya registros aparecerán aquí.',
  size = 'default',
}: {
  slices: DonutChartSlice[]
  total: ReactNode
  totalLabel: string
  /** How a slice's figure reads (hectares, for example), in the middle and the legend. */
  formatValue?: (n: number) => ReactNode
  /** How a hovered slice's figure reads in the middle, when the legend's would not fit the ring. */
  formatCenter?: (n: number) => ReactNode
  emptyIcon?: string
  emptyTitle?: string
  emptyDescription?: string
  /** `large`: a bigger ring with the same text size. `dashboard`: half of its card from @lg. */
  size?: keyof typeof GEOMETRY
}) {
  const initialSkeleton = useInitialSkeleton()
  const [hoveredI, setHoveredI] = useState<number | null>(null)
  if (initialSkeleton) return <DonutSkeleton />
  const hasData = slices.some((s) => s.value > 0)
  if (!hasData) {
    return (
      <EmptyState
        icon={emptyIcon}
        title={emptyTitle}
        description={emptyDescription}
        illustration={<DonutPlaceholder />}
        className="flex-1 justify-center"
      />
    )
  }
  const { size: SIZE, ring } = GEOMETRY[size]
  const C = SIZE / 2
  const sum = slices.reduce((s, d) => s + d.value, 0) || 1

  // Running total before each slice, so each arc starts where the previous one ends.
  const before = slices.map((_, k) =>
    slices.slice(0, k).reduce((t, x) => t + Math.max(x.value, 0), 0),
  )
  const paths = slices
    .map((d, i) => {
      if (d.value <= 0) return null
      const start = (before[i] / sum) * Math.PI * 2 - Math.PI / 2
      const end = ((before[i] + d.value) / sum) * Math.PI * 2 - Math.PI / 2
      if (end - start < 0.001) return null
      return { i, midA: (start + end) / 2, path: arc(start, end, SIZE) }
    })
    .filter((p): p is { i: number; midA: number; path: string } => p !== null)

  const hovered = hoveredI !== null ? slices[hoveredI] : null
  const centerLabel = hovered ? capitalize(hovered.name) : totalLabel
  const centerLines = (() => {
    if (centerLabel.length <= 12 || !centerLabel.includes(' ')) return [centerLabel]
    const words = centerLabel.split(/\s+/)
    const mid = Math.ceil(words.length / 2)
    return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')]
  })()

  return (
    // The ring follows the card's own width, not the screen's: in a narrow card the
    // legend goes under it with the whole width, in a wide one beside it.
    <div className="@container flex flex-1 flex-col">
      <div
        className={cn(
          'flex flex-1 flex-col items-center gap-5 px-6 pt-1 pb-6 @lg:gap-6',
          size === 'dashboard' ? '@lg:grid @lg:grid-cols-2' : '@lg:flex-row',
        )}
      >
        <div className={cn('shrink-0', ring)}>
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="h-auto w-full">
            {paths.map(({ i, midA, path }) => (
              <path
                key={i}
                d={path}
                fill={slices[i].color ?? chartColor(i)}
                onMouseEnter={() => setHoveredI(i)}
                onMouseLeave={() => setHoveredI(null)}
                onClick={slices[i].onSelect}
                style={{
                  opacity: hoveredI !== null && hoveredI !== i ? 0.3 : 1,
                  transform:
                    hoveredI === i
                      ? `translate(${(Math.cos(midA) * 5).toFixed(2)}px, ${(Math.sin(midA) * 5).toFixed(2)}px)`
                      : 'none',
                  transition: 'opacity 180ms ease, transform 180ms ease',
                  cursor: slices[i].onSelect ? 'pointer' : 'default',
                }}
              />
            ))}
            <g textAnchor="middle" className="pointer-events-none font-sans">
              <text
                x={C}
                y={C - (centerLines.length > 1 ? 8 : 4)}
                className="fill-foreground text-2xl font-bold"
              >
                {hovered ? formatCenter(hovered.value) : total}
              </text>
              <text
                x={C}
                y={C + (centerLines.length > 1 ? 8 : 14)}
                className="fill-muted-foreground text-2xs"
              >
                {centerLines.map((line, idx) => (
                  <tspan key={idx} x={C} dy={idx === 0 ? 0 : 11}>
                    {line}
                  </tspan>
                ))}
              </text>
            </g>
          </svg>
        </div>
        <ChartLegend
          className="w-full"
          layout="list"
          selectRole="link"
          activeKey={hovered?.name ?? null}
          onActiveChange={(name) =>
            setHoveredI(name === null ? null : slices.findIndex((d) => d.name === name))
          }
          items={slices.map((d, i) => ({
            key: d.name,
            label: capitalize(d.name),
            color: d.color ?? chartColor(i),
            value: d.detail ?? formatValue(d.value),
            share: `${Math.round((d.value / sum) * 100)}%`,
            onSelect: d.onSelect,
            selectLabel: d.selectLabel,
          }))}
        />
      </div>
    </div>
  )
}
