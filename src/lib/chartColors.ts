/**
 * What the Panel charts share (with `ChartTooltip`): one palette and the label casing.
 * Each chart sits in a `SectionCard` and shows `EmptyState` when it has nothing to draw.
 */

/** Series colours, in order: the same product or category keeps its colour across charts. */
export const CHART_COLORS = [
  '#1b4332',
  '#d97706',
  '#5c9a78',
  '#0891b2',
  '#7c3aed',
  '#b36110',
  '#285a44',
  '#be185d',
  '#1d4ed8',
  '#8fbfa5',
  '#374151',
  '#65a30d',
]

export const chartColor = (i: number) => CHART_COLORS[i % CHART_COLORS.length]

export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
