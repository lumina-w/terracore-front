import React from 'react'
import { Popover } from '@/components/ui/popover'
import { TextAction } from '@/components/ui/text-action'
import { cn } from '@/lib/utils'
import { SkeletonStatus, useInitialSkeleton } from '@/components/ui/skeleton'
import { ChartTooltip } from '@/components/molecules/chart-tooltip'
import { Collapse } from '@/components/molecules/collapse'
import { kpiStatusTone, type KpiStatus } from '@/components/molecules/kpiStatus'
import { toneChip, type Tone } from '@/components/molecules/tones'

/**
 * The one summary card of the app: Panel, Finanzas, Producción and the summary rows of
 * Animales, Cultivos, Insumos, Salud animal and Herramientas.
 */
type KpiCardProps = {
  label: React.ReactNode
  /** Module name used when there are no records and the label does not identify it. */
  emptyStateModule?: string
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

/**
 * True inside a card whose figure is 0 or has no records: its bar stays an empty
 * track and its chips give way to the empty text, whatever the module passes.
 */
const KpiNoData = React.createContext(false)

/** True when the figure reads as 0: a number, or a text that starts with one ("0 de 4", "$ 0"). */
function isZeroFigure(value: React.ReactNode): boolean {
  if (typeof value === 'number') return value === 0
  if (typeof value !== 'string') return false
  const first = value.match(/-?\d[\d.,]*/)?.[0]
  return first !== undefined && Number(first.replace(/[.,]/g, '')) === 0
}

// eslint-disable-next-line react-refresh/only-export-components
export function useKpiTint() {
  return React.useContext(KpiTint)
}

function sourceModule(label: React.ReactNode): string {
  const text = String(label).toLocaleLowerCase('es-CO')
  if (/estado de salud|distribución por estado de salud/.test(text)) return 'Animales'
  if (/vacuna|refuerzo|salud/.test(text)) return 'Salud animal'
  if (/animal|hato/.test(text)) return 'Animales'
  if (/insumo|inventario|stock/.test(text)) return 'Insumos'
  if (/cultivo|ciclo|hectárea|área/.test(text)) return 'Cultivos'
  if (/producción|lote|promedio diario|mes anterior|variación/.test(text)) return 'Producción'
  if (/finanza|resultado|ingreso|gasto|utilidad/.test(text)) return 'Finanzas'
  if (/herramienta|mantenimiento|equipo/.test(text)) return 'Herramientas'
  if (/personal|trabajador|hora registrada|costo de personal/.test(text)) return 'Personal'
  if (/compra|pagado/.test(text)) return 'Compras'
  if (/venta|cobrado|por cobrar/.test(text)) return 'Ventas'
  if (/proveedor/.test(text)) return 'Proveedores'
  if (/pérdida|registro/.test(text)) return 'Pérdidas'
  if (/usuario|operario|colaborador|acceso|cupo/.test(text)) return 'Usuarios'
  if (/sede|ubicación/.test(text)) return 'Sedes'
  if (/notificación/.test(text)) return 'Notificaciones'
  return 'este módulo'
}

function withoutRepeatedValue(value: React.ReactNode, sub: React.ReactNode): React.ReactNode {
  if ((typeof value !== 'string' && typeof value !== 'number') || typeof sub !== 'string')
    return sub
  const figure = String(value).trim()
  if (!figure) return sub
  const escaped = figure.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return sub.replace(new RegExp(`^${escaped}(?=\\s|$)[\\s·,-]*`, 'u'), '').trimStart()
}

const shell: Partial<Record<Tone, string>> = {
  success: 'bg-success-100 border-success-300',
  danger: 'bg-destructive-100 border-destructive-300',
  warning: 'bg-warning-100 border-warning-300',
  info: 'bg-info-100 border-info-300',
  pending: 'bg-pending-100 border-pending-300',
}
const valueColor: Partial<Record<Tone, string>> = {
  success: 'text-success-foreground',
  danger: 'text-destructive-900',
  warning: 'text-warning-foreground',
  info: 'text-info-foreground',
  pending: 'text-pending-foreground',
}
const subColor: Partial<Record<Tone, string>> = {
  success: 'text-success-foreground',
  danger: 'text-destructive-900',
  warning: 'text-warning-foreground',
  info: 'text-info-foreground',
  pending: 'text-pending-foreground',
}

/** Tones a card can take: the states. The brand colours (`primary`, `accent`) read as white. */
const STATE_TONES: ReadonlySet<Tone> = new Set(['success', 'danger', 'warning', 'info', 'pending'])
const asStateTone = (t: Tone): Tone => (STATE_TONES.has(t) ? t : 'neutral')
const IDLE_CHIP = 'bg-idle-100 text-idle-foreground'

export function KpiCard({
  label,
  emptyStateModule,
  value,
  sub,
  icon,
  tone: toneProp = 'neutral',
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
  const initialSkeleton = useInitialSkeleton()
  if (initialSkeleton) return <KpiCardSkeleton className={className} />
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
  // A status count, when given, says whether there is something to show (a full
  // quota reads "0 de 10" and still has information); otherwise the figure does.
  const statusCount = status && 'count' in status ? status.count : undefined
  const hasInformation =
    !subEmpty && !(statusCount != null ? statusCount === 0 : isZeroFigure(value))
  const tone = !hasInformation ? 'neutral' : asStateTone(status ? kpiStatusTone(status) : toneProp)
  const tinted = !hasInformation
    ? false
    : status
      ? tone !== 'neutral'
      : (tintedProp ?? (tone !== 'success' && tone !== 'info' && tone in shell))
  const clickable = Boolean(onClick) && !action
  const Root = clickable ? 'button' : 'div'
  const iconChip = (
    <span
      className={cn(
        'flex size-10 shrink-0 items-center justify-center rounded-lg',
        tinted ? cn('bg-white', valueColor[tone]) : tone === 'neutral' ? IDLE_CHIP : toneChip[tone],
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
      {(sub || !hasInformation) && (
        <span
          className={cn(
            'text-xs font-medium',
            !hasInformation
              ? 'text-muted-foreground italic opacity-70'
              : (subColor[tone] ?? 'text-muted-foreground'),
            compact && 'line-clamp-2',
          )}
        >
          {!hasInformation
            ? `(No hay registros en ${emptyStateModule ?? sourceModule(label)})`
            : withoutRepeatedValue(value, sub)}
        </span>
      )}
    </span>
  )
  // A KPI never renders as an isolated number. When a module does not provide its
  // own breakdown, the base component still preserves the shared skeleton: bar,
  // state and an explanatory info card.
  const detail = children ?? (
    <KpiDistribution
      open
      label={`Desglose de ${String(label)}`}
      items={[]}
      empty={<KpiEmpty>Sin registros para este indicador</KpiEmpty>}
      note={`Resume ${String(label).toLocaleLowerCase('es-CO')} con los datos disponibles.`}
    />
  )
  const labelText = (
    <span className={cn('text-sm font-medium', 'text-muted-foreground')}>{label}</span>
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
        {/* Every KPI has the shared detail skeleton, so its figure always aligns with
            the top of its icon before the bar, state and information card. */}
        <span className={cn('flex w-full justify-between gap-2', 'items-start')}>
          {figures}
          {iconChip}
        </span>
        <KpiNoData.Provider value={!hasInformation}>
          <KpiTint.Provider value={tinted}>{detail}</KpiTint.Provider>
        </KpiNoData.Provider>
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
      {!clickable && (
        <KpiNoData.Provider value={!hasInformation}>
          <KpiTint.Provider value={tinted}>{detail}</KpiTint.Provider>
        </KpiNoData.Provider>
      )}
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

/** Informative explanation under a KPI's detail, visually consistent with Finanzas. */
export function KpiNote({ children }: { children: React.ReactNode }) {
  const onTint = React.useContext(KpiTint)
  return (
    <p
      className={cn(
        'm-0 rounded-lg border px-3 py-2 text-2xs leading-relaxed',
        onTint
          ? 'border-border bg-white text-foreground'
          : 'border-info-300 bg-info-100 text-info-foreground',
      )}
    >
      {children}
    </p>
  )
}

/** What a card says when its detail has nothing to show. */
export function KpiEmpty({ children }: { children: React.ReactNode }) {
  return <span className="text-xs italic text-muted-foreground">{children}</span>
}

/**
 * The phrase between an empty bar and its note when the module gives none: a card
 * never shows an empty bar without saying why.
 */
const defaultEmpty = (label: string) => `Sin registros de ${label.toLocaleLowerCase('es-CO')}`

/** The placeholder of a KpiCard while its data loads. */
export function KpiCardSkeleton({ className }: { className?: string }) {
  return (
    <SkeletonStatus
      label="Cargando indicador…"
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
    </SkeletonStatus>
  )
}

export type KpiRow = { key: string; label: React.ReactNode; detail?: React.ReactNode }

function tooltipText(value: React.ReactNode, fallback: string): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : fallback
}

function rowTooltip(row: KpiRow): React.ReactNode {
  return (
    <ChartTooltip
      title={tooltipText(row.label, row.key)}
      rows={[
        {
          label: 'Detalle',
          value: tooltipText(row.detail, 'Registro incluido'),
        },
      ]}
    />
  )
}

/** Up to `max` rows "label ... detail", then "y N más": the detail of a card that lists records. */
export function KpiRowList({
  rows,
  open,
  empty,
  note,
  label = 'Desglose del indicador',
  max = 3,
}: {
  rows: KpiRow[]
  open: boolean
  empty: React.ReactNode
  note?: React.ReactNode
  /** Accessible label for the common distribution bar. */
  label?: string
  max?: number
}) {
  const noData = React.useContext(KpiNoData)
  if (noData) rows = []
  const explanatoryNote =
    note ?? `Resume ${label.toLocaleLowerCase('es-CO')} con los datos disponibles.`
  return (
    <div>
      <KpiBar
        label={label}
        segments={rows.map((row) => ({
          key: row.key,
          value: 1,
          className: 'bg-info',
          tooltip: rowTooltip(row),
        }))}
      />
      <Collapse open={open}>
        <div className="flex flex-col gap-2.5 pt-3.5">
          {rows.length === 0 ? (
            (empty ?? <KpiEmpty>{defaultEmpty(label)}</KpiEmpty>)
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
          <KpiNote>{explanatoryNote}</KpiNote>
        </div>
      </Collapse>
    </div>
  )
}

export type KpiDistributionItem = {
  key: string
  label: React.ReactNode
  /** What the chip prints ("12", "3,5 ha", "$ 1,2 M"). */
  count: React.ReactNode
  /** Size of its bar segment; a part with 0 is left out of bar and chips. Defaults to `count` when it is a number. */
  value?: number
  /**
   * Its state, as a bar class: `bg-success` (positive), `bg-destructive` (negative),
   * `bg-warning`, `bg-info`, `bg-pending` or `bg-idle` (a zero or a remainder). Any
   * other value, or none, makes it a category with the next categorical colour.
   */
  barClass?: string
  /** Ignored: the chip always takes the colour of its segment. */
  chipClass?: string
  icon?: React.ReactNode
  /** The breakdown shown on hover, over the chip and over the segment alike. */
  tooltip?: React.ReactNode
  /** Extra rows for the shared tooltip when a category has richer source data. */
  tooltipRows?: { label: string; value: string; color?: string }[]
}

const itemValue = (i: KpiDistributionItem) => i.value ?? (typeof i.count === 'number' ? i.count : 1)

function distributionTooltip(item: KpiDistributionItem): React.ReactNode {
  const countText = tooltipText(item.count, '')
  if (item.tooltip) {
    if (React.isValidElement(item.tooltip) && item.tooltip.type === ChartTooltip) {
      const chartTip = item.tooltip as React.ReactElement<{
        rows: { label: string; value: string; color?: string }[]
        omitValues?: string[]
      }>
      const rows = chartTip.props.rows.filter((row) => row.value !== countText)
      if (rows.length === 0) return null
      return React.cloneElement(chartTip, { rows, omitValues: countText ? [countText] : [] })
    }
    return item.tooltip
  }
  const detailRows = (item.tooltipRows ?? []).filter((row) => row.value !== countText)
  if (detailRows.length === 0) return null
  return (
    <ChartTooltip
      title={tooltipText(item.label, item.key)}
      rows={detailRows}
      omitValues={countText ? [countText] : []}
    />
  )
}

/**
 * Bar plus chips of one distribution, linked: hovering a part, in the bar or in the
 * chips, fades the rest and shows its breakdown (the way the Panel's donut does). The
 * bar stays when the summary is collapsed; the chips, `children` and the note fold away.
 * Every KPI uses this same bar so its visual structure remains consistent across modules.
 */
type PartLook = { bar: string; chip: string }

/** The look of each state, the same in every KPI of the app (`index.css`). */
const STATE_LOOK = {
  success: { bar: 'bg-success', chip: 'bg-success-100 text-success-foreground' },
  danger: { bar: 'bg-destructive', chip: 'bg-destructive-100 text-destructive-900' },
  warning: { bar: 'bg-warning', chip: 'bg-warning-100 text-warning-foreground' },
  info: { bar: 'bg-info', chip: 'bg-info-100 text-info-foreground' },
  pending: { bar: 'bg-pending', chip: 'bg-pending-100 text-pending-foreground' },
  idle: { bar: 'bg-idle-300', chip: 'bg-idle-100 text-idle-foreground' },
} satisfies Record<string, PartLook>

/**
 * Parts that are neither good nor bad (roles, types), in this fixed order. Spelled
 * out so Tailwind finds every class.
 */
const CATEGORICAL: PartLook[] = [
  { bar: 'bg-cat-1', chip: 'bg-cat-1-100 text-cat-1-foreground' },
  { bar: 'bg-cat-2', chip: 'bg-cat-2-100 text-cat-2-foreground' },
  { bar: 'bg-cat-3', chip: 'bg-cat-3-100 text-cat-3-foreground' },
  { bar: 'bg-cat-4', chip: 'bg-cat-4-100 text-cat-4-foreground' },
  { bar: 'bg-cat-5', chip: 'bg-cat-5-100 text-cat-5-foreground' },
  { bar: 'bg-cat-6', chip: 'bg-cat-6-100 text-cat-6-foreground' },
  { bar: 'bg-cat-7', chip: 'bg-cat-7-100 text-cat-7-foreground' },
  { bar: 'bg-cat-8', chip: 'bg-cat-8-100 text-cat-8-foreground' },
]

/**
 * The categorical colours of the `index`-th category, for a list outside a KPI that
 * must match the KPI bar of the same categories (the roles of Usuarios).
 */
// eslint-disable-next-line react-refresh/only-export-components
export function categoryLook(index: number): PartLook {
  return CATEGORICAL[index % CATEGORICAL.length]
}

/** The state a part's bar class names, or null when it is a category. */
function stateOf(barClass: string | undefined): keyof typeof STATE_LOOK | null {
  const c = barClass?.split('/')[0]
  switch (c) {
    case 'bg-success':
      return 'success'
    case 'bg-destructive':
    case 'bg-danger':
      return 'danger'
    case 'bg-warning':
    case 'bg-warning-dot':
      return 'warning'
    case 'bg-info':
      return 'info'
    case 'bg-pending':
      return 'pending'
    case 'bg-idle':
    case 'bg-idle-300':
    case 'bg-muted-foreground':
    case 'bg-border':
    case 'bg-border-strong':
      return 'idle'
    default:
      return null
  }
}

/**
 * The colours of every part of a distribution, decided here and not by the module: a
 * part whose `barClass` names a state keeps that state's colours; any other part
 * (a role, a type, a brand colour) takes the next categorical colour, in item order,
 * so the same list always paints the same way. The chip always matches its segment.
 */
function partLooks<T extends { barClass?: string }>(items: T[]): (T & PartLook)[] {
  let next = 0
  return items.map((i) => {
    const state = stateOf(i.barClass)
    const look = state ? STATE_LOOK[state] : CATEGORICAL[next++ % CATEGORICAL.length]
    return { ...i, ...look }
  })
}

export function KpiDistribution({
  items,
  label,
  open,
  empty,
  note,
  max = 10,
  showZeroItems = false,
  children,
}: {
  items: KpiDistributionItem[]
  /** Accessible name of the bar. */
  label: string
  open: boolean
  /** Shown instead of the chips when no part has a value. */
  empty: React.ReactNode
  note?: React.ReactNode
  /** Chips shown at most; the rest fold into one "y N más" chip that lists them on hover. */
  max?: number
  /** Keep zero-valued categories visible when the KPI has at least one record. */
  showZeroItems?: boolean
  children?: React.ReactNode
}) {
  const [active, setActive] = React.useState<string | null>(null)
  const noData = React.useContext(KpiNoData)
  const looks = partLooks(noData ? [] : items)
  const hasValues = looks.some((i) => itemValue(i) > 0)
  const parts = looks.filter((i) => itemValue(i) > 0 || (showZeroItems && hasValues))
  const shown = parts.slice(0, max)
  const rest = parts.slice(max)
  const explanatoryNote =
    note ?? `Resume ${label.toLocaleLowerCase('es-CO')} con los datos y filtros seleccionados.`
  return (
    <div>
      <KpiBar
        label={label}
        activeKey={active}
        onHoverChange={setActive}
        segments={looks.map((i) => ({
          key: i.key,
          value: itemValue(i),
          className: i.bar,
          tooltip: distributionTooltip(i),
        }))}
      />
      <Collapse open={open}>
        <div className="flex flex-col gap-2.5 pt-3.5">
          {parts.length === 0 ? (
            (empty ?? <KpiEmpty>{defaultEmpty(label)}</KpiEmpty>)
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {shown.map((i) => (
                <KpiChip
                  key={i.key}
                  label={i.label}
                  count={i.count}
                  icon={i.icon}
                  className={i.chip}
                  tooltip={distributionTooltip(i)}
                  dimmed={active !== null && active !== i.key}
                  onHoverChange={(on) => setActive(on ? i.key : null)}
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
          <KpiNote>{explanatoryNote}</KpiNote>
        </div>
      </Collapse>
    </div>
  )
}
