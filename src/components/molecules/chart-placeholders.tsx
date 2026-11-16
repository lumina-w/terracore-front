/**
 * The outline of each Panel chart, drawn in the amber accent colour, shown by its empty
 * state so the card keeps the shape of the chart it will hold.
 */
const stroke = 'var(--color-accent-100)'

function Axes({ height }: { height: number }) {
  const base = height - 12
  const grid = [Math.round(base * 0.4), Math.round(base * 0.7)]
  return (
    <>
      <line x1="20" y1="8" x2="20" y2={base} stroke={stroke} strokeWidth="1.5" />
      <line x1="20" y1={base} x2="215" y2={base} stroke={stroke} strokeWidth="1.5" />
      {grid.map((y) => (
        <line
          key={y}
          x1="20"
          y1={y}
          x2="215"
          y2={y}
          stroke={stroke}
          strokeWidth="0.75"
          strokeDasharray="4 3"
        />
      ))}
    </>
  )
}

export function LineChartPlaceholder() {
  return (
    <svg width="220" height="72" viewBox="0 0 220 72" aria-hidden="true">
      <Axes height={72} />
    </svg>
  )
}

export function BarChartPlaceholder() {
  const bars = [
    [33, 38, 30],
    [66, 20, 48],
    [99, 48, 20],
    [132, 30, 38],
    [165, 42, 26],
  ]
  return (
    <svg width="220" height="80" viewBox="0 0 220 80" aria-hidden="true">
      <Axes height={80} />
      {bars.map(([x, y, h]) => (
        <rect key={x} x={x} y={y} width="20" height={h} rx="2" fill={stroke} />
      ))}
    </svg>
  )
}

export function DonutPlaceholder() {
  return (
    <svg width="84" height="84" viewBox="0 0 84 84" aria-hidden="true">
      <circle cx="42" cy="42" r="30" fill="none" stroke={stroke} strokeWidth="12" />
    </svg>
  )
}

/** Three fading rows, for a list panel (Actividad reciente) that has nothing yet. */
export function ListPlaceholder() {
  return (
    <div className="flex w-full max-w-50 flex-col gap-2.5" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-center gap-3" style={{ opacity: 1 - i * 0.18 }}>
          <div className="size-7 shrink-0 rounded-full bg-border/50" />
          <div className="flex flex-1 flex-col gap-1">
            <div className="h-2.5 w-4/5 rounded-full bg-border/60" />
            <div className="h-2 w-1/3 rounded-full bg-border/40" />
          </div>
        </div>
      ))}
    </div>
  )
}
