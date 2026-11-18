import React from 'react'
import { Popover } from '@/components/ui/popover'
import { TextAction } from '@/components/ui/text-action'
import { cn } from '@/lib/utils'
import { ChartTooltip } from './chart-tooltip'
import { Collapse } from './collapse'
import { kpiStatusTone, type KpiStatus } from './kpiStatus'
import { toneChip, type Tone } from './tones'

/**
 * The one summary card of the app: Panel, Finanzas, Producción and the summary rows of
 * Animales, Cultivos, Insumos, Salud animal and Herramientas.
 */
type KpiCardProps = {
  label: React.ReactNode
  /** Big figure. Omit when the body is a custom visual (e.g. a health bar as children). */
  value?: React.ReactNode
  sub?: React.ReactNode
  icon: React.ReactNode
  /** danger, warning and accent also tint the card itself. */
  tone?: Tone
  /**
   * The state of the figure (`kpiStatus.ts`): it picks the colour, red, yellow, green,
   * blue or white, and tints the card. Wins over `tone` and `tinted`.
   */
  status?: KpiStatus
  /** Tints the card with its tone even when that tone is white by default (success). */
  tinted?: boolean
  onClick?: () => void
  /** With onClick: the card is a toggle (a filter) and this is its state. */
  pressed?: boolean
  /** Extra content at the bottom of the card, such as a breakdown or a dropdown. Ignored when the card is a button. */
  children?: React.ReactNode
  /**
   * Link in the top right corner (a TextAction). With it the icon moves to the
   * bottom right and the card itself is not a button: a link inside a button
   * is not valid markup and a screen reader announces both.
   */
  action?: React.ReactNode
  /** The usual `action`: a TextAction link with its icon, sized by `density`. */
  link?: { label: string; icon?: React.ReactNode; onClick: () => void }
  /** `compact`: tighter padding and a smaller link on a phone, and `sub` kept to two lines (the Panel's five cards). */
  density?: 'default' | 'compact'
  /** `sub` says there are no records behind the figure: italic and dimmed. */
  subEmpty?: boolean
  /** Colours the figure on a white card: a rise (`positive`) or a fall (`negative`). */
  valueTone?: 'positive' | 'negative'
  /** Hides the icon chip below md, for rows of three cards on a phone. */
  hideIconOnMobile?: boolean
  /** Shown beside the card on hover, from md up (a ChartTooltip with a breakdown). */
  tooltip?: React.ReactNode
  className?: string
}

/** True inside a tinted card: its chips, empty bars and info cards turn white to stand out. */
const KpiTint = React.createContext(false)

// eslint-disable-next-line react-refresh/only-export-components
export function useKpiTint() {
  return React.useContext(KpiTint)
}

const shell: Partial<Record<Tone, string>> = {
  success: 'bg-success-100 border-success-300',
  danger: 'bg-destructive-100 border-destructive-300',
  warning: 'bg-warning-100 border-warning-300',
  accent: 'bg-accent-50 border-accent-100',
  info: 'bg-info-100 border-info-300',
}
const valueColor: Partial<Record<Tone, string>> = {
  success: 'text-success-foreground',
  danger: 'text-destructive-900',
  warning: 'text-warning-foreground',
  accent: 'text-accent-900',
  info: 'text-info-foreground',
}
const subColor: Partial<Record<Tone, string>> = {
  success: 'text-success-foreground',
  danger: 'text-destructive-900',
  warning: 'text-warning-foreground',
  accent: 'text-accent-800',
  info: 'text-info-foreground',
}

export function KpiCard({
  label,
  value,
  sub,
  icon,
  tone: toneProp = 'primary',
  status,
  tinted: tintedProp,
  onClick,
  pressed,
  children,
  action: actionProp,
  link,
  density = 'default',
  subEmpty,
  valueTone,
  hideIconOnMobile,
  tooltip,
  className,
}: KpiCardProps) {
  const compact = density === 'compact'
  const action =
    actionProp ??
    (link && (
      <TextAction
        onClick={link.onClick}
        icon={link.icon}
        className={cn(compact && 'max-md:text-xs')}
      >
        {link.label}
      </TextAction>
    ))
  // A state colours the whole card; white (neutral) is a zero, an untinted card.
  const tone = status ? kpiStatusTone(status) : toneProp
  const tinted = status
    ? tone !== 'neutral'
    : (tintedProp ?? (tone !== 'success' && tone !== 'info' && tone in shell))
  const clickable = Boolean(onClick) && !action
  const Root = clickable ? 'button' : 'div'
  const iconChip = (
    <span
      className={cn(
        'flex size-10 shrink-0 items-center justify-center rounded-lg',
        tinted ? cn('bg-white', valueColor[tone]) : toneChip.accent,
        hideIconOnMobile && 'max-md:hidden',
      )}
    >
      {icon}
    </span>
  )
  const figures = (value !== undefined || sub) && (
    <span className="flex min-w-0 flex-col gap-1">
      {value !== undefined && (
        <span
          className={cn(
            'tc-kpi',
            (tinted && valueColor[tone]) ||
              (valueTone === 'positive' && 'text-success-foreground') ||
              (valueTone === 'negative' && 'text-destructive-900') ||
              'text-foreground',
          )}
        >
          {value}
        </span>
      )}
      {sub && (
        <span
          className={cn(
            'text-xs font-medium',
            subEmpty
              ? 'text-muted-foreground italic opacity-70'
              : (subColor[tone] ?? 'text-muted-foreground'),
            compact && 'line-clamp-2',
          )}
        >
          {sub}
        </span>
      )}
    </span>
  )
  const labelText = (
    <span
      className={cn(
        'text-sm font-medium',
        tone === 'accent' ? 'text-accent-800' : 'text-muted-foreground',
      )}
    >
      {label}
    </span>
  )
  const hover = tooltip && (
    <span className="pointer-events-none absolute top-0 left-full z-20 ml-3 opacity-0 transition-opacity duration-150 group-hover:opacity-100 max-md:hidden">
      {tooltip}
    </span>
  )
  const base = cn(
    // As tall as its content, never stretched by a taller neighbour, with a minimum
    // so a card without detail still keeps the size of a card.
    'flex h-fit min-h-36 flex-col gap-5 rounded-xl border p-5 text-left',
    compact && 'max-md:gap-3.5 max-md:p-3.5',
    tooltip && 'group relative',
    tinted ? shell[tone] : 'bg-white border-border',
  )
  if (action) {
    return (
      <div data-kpi-card="" className={cn(base, className)}>
        <span className="flex w-full flex-wrap items-start justify-between gap-x-2 gap-y-1">
          {labelText}
          {action}
        </span>
        {/* Without a body the figure sits on the bottom line; with one it follows the
            label and the icon tops the figure, so a row of cards keeps both level
            whatever the length of each sub or body. */}
        <span
          className={cn(
            'flex w-full justify-between gap-2',
            children ? 'items-start' : 'mt-auto items-end',
          )}
        >
          {figures}
          {iconChip}
        </span>
        <KpiTint.Provider value={tinted}>{children}</KpiTint.Provider>
        {hover}
      </div>
    )
  }
  return (
    <Root
      data-kpi-card=""
      {...(clickable ? { type: 'button' as const, onClick, 'aria-pressed': pressed } : {})}
      className={cn(
        base,
        'transition-[border-color,box-shadow] duration-150',
        clickable &&
          'cursor-pointer focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
        clickable && pressed === undefined && 'hover:shadow-md',
        pressed === true && 'border-primary shadow-[0_0_0_3px_rgba(27,67,50,0.12)]',
        pressed === false && 'hover:border-border-strong',
        className,
      )}
    >
      <span className="flex w-full items-center justify-between gap-2">
        {labelText}
        {iconChip}
      </span>
      {figures}
      {/* Children may hold controls, which cannot live inside a button. */}
      {!clickable && <KpiTint.Provider value={tinted}>{children}</KpiTint.Provider>}
      {hover}
    </Root>
  )
}

/**
 * Where a hover breakdown sits: the hovered element's box, or null while nothing is
 * hovered. Closes on scroll and resize, since the popover is fixed to that box.
 */
function useHoverAnchor() {
  const [anchor, setAnchor] = React.useState<DOMRect | null>(null)
  React.useEffect(() => {
    if (!anchor) return
    const hide = () => setAnchor(null)
    window.addEventListener('scroll', hide, true)
    window.addEventListener('resize', hide)
    return () => {
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('resize', hide)
    }
  }, [anchor])
  return [anchor, setAnchor] as const
}

/**
 * The breakdown above a hovered chip or bar segment. It goes to the body with fixed
 * position: the card's Collapse clips its content, so an absolute popover would be cut off.
 */
function HoverTip({ anchor, children }: { anchor: DOMRect | null; children: React.ReactNode }) {
  if (!anchor || !children) return null
  // The chart tooltip brings its own card, so the popover adds no box of its own.
  return (
    <Popover
      open
      anchor={anchor}
      tooltip
      side="top"
      align="center"
      className="overflow-visible rounded-none border-0 bg-transparent shadow-none max-md:hidden"
    >
      {children}
    </Popover>
  )
}

const DIM = 'transition-opacity duration-150'

type KpiChipProps = {
  label: React.ReactNode
  count: React.ReactNode
  /** Background and text classes of the pill; muted by default. */
  className?: string
  /** Leading glyph, about 15px, drawn in the pill's text colour. */
  icon?: React.ReactNode
  /** Shown above the chip on hover or keyboard focus (a ChartTooltip with a breakdown). */
  tooltip?: React.ReactNode
  /** Faded, because another part of the same distribution is hovered. */
  dimmed?: boolean
  onHoverChange?: (hovered: boolean) => void
}

/** A "label count" pill inside a KpiCard, with an optional breakdown on hover. */
export function KpiChip({
  label,
  count,
  className,
  icon,
  tooltip,
  dimmed,
  onHoverChange,
}: KpiChipProps) {
  const onTint = React.useContext(KpiTint)
  const [anchor, setAnchor] = useHoverAnchor()
  const show = (e: React.SyntheticEvent<HTMLElement>) => {
    if (tooltip) setAnchor(e.currentTarget.getBoundingClientRect())
    onHoverChange?.(true)
  }
  const hide = () => {
    setAnchor(null)
    onHoverChange?.(false)
  }
  const interactive = Boolean(tooltip || onHoverChange)

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-pill py-1 pr-3 pl-2.5 text-[13px]',
        DIM,
        className ?? 'bg-muted text-foreground',
        onTint && 'bg-white',
        dimmed && 'opacity-35',
        interactive &&
          'cursor-default focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
      )}
      {...(interactive
        ? { tabIndex: 0, onMouseEnter: show, onMouseLeave: hide, onFocus: show, onBlur: hide }
        : {})}
    >
      {icon && (
        <span aria-hidden="true" className="flex shrink-0">
          {icon}
        </span>
      )}
      <span>
        {label}
        {count != null && (
          <>
            {' '}
            <strong className="font-semibold">{count}</strong>
          </>
        )}
      </span>
      <HoverTip anchor={anchor}>{tooltip}</HoverTip>
    </span>
  )
}

export type KpiBarSegment = {
  key: string
  value: number
  className: string
  /** Shown above the segment on hover. */
  tooltip?: React.ReactNode
}

/**
 * The distribution bar of a KpiCard: one segment per part, sized by its value. With
 * nothing to show it stays as an empty gray track, so the card keeps its shape.
 */
export function KpiBar({
  segments,
  label,
  activeKey = null,
  onHoverChange,
}: {
  segments: KpiBarSegment[]
  label: string
  /** The hovered part: the other segments fade. */
  activeKey?: string | null
  onHoverChange?: (key: string | null) => void
}) {
  const onTint = React.useContext(KpiTint)
  const [anchor, setAnchor] = useHoverAnchor()
  const [tipKey, setTipKey] = React.useState<string | null>(null)
  const shown = segments.filter((s) => s.value > 0)
  return (
    <div
      className={cn(
        'flex h-2.5 gap-0.5 overflow-hidden rounded-pill',
        shown.length === 0 && (onTint ? 'bg-white/70' : 'bg-border'),
      )}
      role="img"
      aria-label={label}
    >
      {shown.map((s) => (
        <span
          key={s.key}
          data-key={s.key}
          className={cn(s.className, DIM, activeKey && activeKey !== s.key && 'opacity-30')}
          style={{ flex: s.value }}
          onMouseEnter={(e) => {
            setAnchor(e.currentTarget.getBoundingClientRect())
            setTipKey(s.key)
            onHoverChange?.(s.key)
          }}
          onMouseLeave={() => {
            setAnchor(null)
            setTipKey(null)
            onHoverChange?.(null)
          }}
        />
      ))}
      <HoverTip anchor={anchor}>{shown.find((s) => s.key === tipKey)?.tooltip}</HoverTip>
    </div>
  )
}

/** The small print at the bottom of a KpiCard: what the figures count and what they leave out. */
export function KpiNote({ children }: { children: React.ReactNode }) {
  return <p className="m-0 text-2xs text-muted-foreground">{children}</p>
}

/** What a card says when its detail has nothing to show. */
export function KpiEmpty({ children }: { children: React.ReactNode }) {
  return <span className="text-xs italic text-muted-foreground">{children}</span>
}

/** The placeholder of a KpiCard while its data loads. */
export function KpiCardSkeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'flex h-fit min-h-36 flex-col gap-3.5 rounded-xl border border-border bg-white px-5 py-[18px]',
        className,
      )}
    >
      <div className="h-3.5 w-28 rounded tc-skeleton" />
      <div className="h-[30px] w-14 rounded tc-skeleton" />
      <div className="h-2.5 w-full rounded-pill tc-skeleton" />
      <div className="flex flex-wrap gap-1.5">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-6 w-16 rounded-pill tc-skeleton" />
        ))}
      </div>
    </div>
  )
}

export type KpiRow = { key: string; label: React.ReactNode; detail?: React.ReactNode }

/** Up to `max` rows "label ... detail", then "y N más": the detail of a card that lists records. */
export function KpiRowList({
  rows,
  open,
  empty,
  note,
  max = 3,
}: {
  rows: KpiRow[]
  open: boolean
  empty: React.ReactNode
  note?: React.ReactNode
  max?: number
}) {
  return (
    <Collapse open={open}>
      <div className="flex flex-col gap-2.5">
        {rows.length === 0 ? (
          empty
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-xs">
            {rows.slice(0, max).map((r) => (
              <li key={r.key} className="flex justify-between gap-2">
                <span className="truncate text-foreground">{r.label}</span>
                {r.detail != null && (
                  <span className="shrink-0 tabular-nums text-muted-foreground">{r.detail}</span>
                )}
              </li>
            ))}
            {rows.length > max && (
              <li className="text-muted-foreground">y {rows.length - max} más</li>
            )}
          </ul>
        )}
        {note && <KpiNote>{note}</KpiNote>}
      </div>
    </Collapse>
  )
}

export type KpiDistributionItem = {
  key: string
  label: React.ReactNode
  /** What the chip prints ("12", "3,5 ha", "$ 1,2 M"). */
  count: React.ReactNode
  /** Size of its bar segment; a part with 0 is left out of bar and chips. Defaults to `count` when it is a number. */
  value?: number
  /** Colour of its bar segment. */
  barClass?: string
  /** Colour of its chip. */
  chipClass?: string
  icon?: React.ReactNode
  /** The breakdown shown on hover, over the chip and over the segment alike. */
  tooltip?: React.ReactNode
}

const itemValue = (i: KpiDistributionItem) => i.value ?? (typeof i.count === 'number' ? i.count : 1)

/**
 * Bar plus chips of one distribution, linked: hovering a part, in the bar or in the
 * chips, fades the rest and shows its breakdown (the way the Panel's donut does). The
 * bar stays when the summary is collapsed; the chips, `children` and the note fold away.
 * `bar={false}` keeps only the chips, for parts that are not shares of one whole.
 */
/** Colours for a part with no bar colour of its own, or one already taken in the bar. */
const SPARE_BARS = [
  'bg-info',
  'bg-warning',
  'bg-success',
  'bg-accent',
  'bg-destructive',
  'bg-primary',
  'bg-muted-foreground',
]

/**
 * Every part of a bar in its own colour: a part with no colour, or with the colour of
 * an earlier one, takes the first spare colour the bar does not use yet.
 */
function distinctBars<T extends { barClass?: string }>(items: T[]): (T & { barClass: string })[] {
  const used = new Set<string>()
  return items.map((i) => {
    let bar = i.barClass && !used.has(i.barClass) ? i.barClass : undefined
    bar ??= SPARE_BARS.find((c) => !used.has(c)) ?? 'bg-muted-foreground'
    used.add(bar)
    return { ...i, barClass: bar }
  })
}

export function KpiDistribution({
  items,
  label,
  open,
  empty,
  note,
  bar = true,
  max = 10,
  children,
}: {
  items: KpiDistributionItem[]
  /** Accessible name of the bar. */
  label: string
  open: boolean
  /** Shown instead of the chips when no part has a value. */
  empty: React.ReactNode
  note?: React.ReactNode
  bar?: boolean
  /** Chips shown at most; the rest fold into one "y N más" chip that lists them on hover. */
  max?: number
  children?: React.ReactNode
}) {
  const [active, setActive] = React.useState<string | null>(null)
  const parts = items.filter((i) => itemValue(i) > 0)
  const shown = parts.slice(0, max)
  const rest = parts.slice(max)
  return (
    <div>
      {bar && (
        <KpiBar
          label={label}
          activeKey={active}
          onHoverChange={setActive}
          segments={distinctBars(items).map((i) => ({
            key: i.key,
            value: itemValue(i),
            className: i.barClass,
            tooltip: i.tooltip,
          }))}
        />
      )}
      <Collapse open={open}>
        <div className={cn('flex flex-col gap-2.5', bar && 'pt-3.5')}>
          {parts.length === 0 ? (
            empty
          ) : (
            <div className="flex flex-wrap gap-1.5" aria-label={bar ? undefined : label}>
              {shown.map((i) => (
                <KpiChip
                  key={i.key}
                  label={i.label}
                  count={i.count}
                  icon={i.icon}
                  className={i.chipClass}
                  tooltip={i.tooltip}
                  dimmed={active !== null && active !== i.key}
                  onHoverChange={bar ? (on) => setActive(on ? i.key : null) : undefined}
                />
              ))}
              {rest.length > 0 && (
                <KpiChip
                  label={`y ${rest.length} más`}
                  count={null}
                  dimmed={active !== null && !rest.some((i) => i.key === active)}
                  tooltip={
                    <ChartTooltip
                      title={`${rest.length} más`}
                      rows={rest.map((i) => ({
                        label: String(i.label),
                        value:
                          typeof i.count === 'string' || typeof i.count === 'number'
                            ? String(i.count)
                            : '',
                      }))}
                    />
                  }
                />
              )}
            </div>
          )}
          {children}
          {note && <KpiNote>{note}</KpiNote>}
        </div>
      </Collapse>
    </div>
  )
}
