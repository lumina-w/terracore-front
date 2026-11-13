import { useState } from 'react'
import { Collapse } from '@/components/molecules/collapse'
import { fmtQty } from '@/lib/quantity'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { TextAction } from '@/components/ui/text-action'
import { toneChip, type Tone } from '@/components/molecules/tones'
import type { Insumo } from '@/features/insumos/types'
import { getStockLevel } from '@/features/insumos/stock'

type StatTone = Extract<Tone, 'info' | 'success' | 'warning' | 'danger'>

const TONE_STYLES: Record<
  StatTone,
  {
    shell: string
    value: string
    label: string
    chip: string
    divider: string
    pill: string
  }
> = {
  info: {
    shell: 'bg-white border-border',
    value: 'text-foreground',
    label: 'text-muted-foreground',
    chip: toneChip.info,
    divider: 'border-muted',
    pill: 'border-border bg-background text-foreground',
  },
  success: {
    shell: 'bg-white border-border',
    value: 'text-foreground',
    label: 'text-muted-foreground',
    chip: toneChip.success,
    divider: 'border-muted',
    pill: 'border-success-300 bg-success-100 text-success-foreground',
  },
  warning: {
    shell: 'bg-warning-100 border-warning-300',
    value: 'text-warning-foreground',
    label: 'text-warning-foreground',
    chip: 'bg-white text-warning-foreground',
    divider: 'border-warning-300',
    pill: 'border-warning-300 bg-white text-warning-foreground',
  },
  danger: {
    shell: 'bg-destructive-100 border-destructive-300',
    value: 'text-destructive-900',
    label: 'text-destructive-900',
    chip: 'bg-white text-destructive-900',
    divider: 'border-destructive-300',
    pill: 'border-destructive-300 bg-white text-destructive-900',
  },
}

function Pill({
  tone,
  name,
  detail,
}: {
  tone: StatTone
  name: React.ReactNode
  detail: React.ReactNode
}) {
  return (
    <span
      className={cn(
        'inline-flex items-start gap-1 rounded-pill border px-2 py-0.5 text-xs',
        TONE_STYLES[tone].pill,
      )}
    >
      <span className="break-words opacity-70">{name}</span>
      <span className="shrink-0 font-semibold tabular-nums">{detail}</span>
    </span>
  )
}

function StatCard({
  tone,
  label,
  icon,
  value,
  open,
  className,
  children,
}: {
  tone: StatTone
  label: string
  icon: string
  value: React.ReactNode
  open: boolean
  className?: string
  children?: React.ReactNode
}) {
  const styles = TONE_STYLES[tone]
  return (
    <div
      className={cn(
        'flex flex-col rounded-xl border px-3 py-2.5 md:px-5 md:py-[18px]',
        styles.shell,
        className,
      )}
    >
      <div className="flex items-center gap-3.5">
        <span
          className={cn(
            'flex size-11 shrink-0 items-center justify-center rounded-xl max-md:hidden',
            styles.chip,
          )}
        >
          <Icon name={icon} size={22} />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <span
            className={cn(
              'text-xl font-bold leading-none tracking-[-0.02em] tabular-nums md:text-2xl',
              styles.value,
            )}
          >
            {value}
          </span>
          <span className={cn('text-2xs font-medium md:text-xs', styles.label)}>{label}</span>
        </div>
      </div>
      {children && (
        <Collapse open={open}>
          <div
            className={cn('mt-3.5 flex flex-col items-start gap-1.5 border-t pt-3', styles.divider)}
          >
            {children}
          </div>
        </Collapse>
      )}
    </div>
  )
}

function SkeletonCard({ tone, className }: { tone: StatTone; className?: string }) {
  const styles = TONE_STYLES[tone]
  return (
    <div
      className={cn(
        'flex items-center gap-3.5 rounded-xl border px-3 py-2.5 md:px-5 md:py-[18px]',
        styles.shell,
        className,
      )}
    >
      <div className="tc-skeleton size-11 rounded-xl max-md:hidden" />
      <div className="flex flex-col gap-1.5">
        <div className="tc-skeleton h-6 w-12 rounded" />
        <div className="tc-skeleton h-3 w-24 rounded" />
      </div>
    </div>
  )
}

function EmptyNote({ children }: { children: React.ReactNode }) {
  return <span className="text-xs italic text-muted-foreground">{children}</span>
}

const compactCOP = new Intl.NumberFormat('es-CO', { notation: 'compact', maximumFractionDigits: 1 })

export interface SuppliesSummaryCardsProps {
  insumos: Insumo[]
  loading: boolean
}

export function SuppliesSummaryCards({ insumos, loading }: SuppliesSummaryCardsProps) {
  const [open, setOpen] = useState(false)

  const rows = insumos.map((r) => ({ ...r, _stock: getStockLevel(r.cantidad, r.minimo) }))
  const okItems = rows.filter((r) => r._stock === 'Suficiente')
  const bajoItems = rows.filter((r) => r._stock === 'Bajo')
  const critItems = rows.filter((r) => r._stock === 'Crítico')

  const byCategoria = insumos.reduce(
    (acc, r) => {
      acc[r.categoria] = (acc[r.categoria] ?? 0) + 1
      return acc
    },
    {} as Record<string, number>,
  )
  const topCats = Object.entries(byCategoria)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
  const valueOf = (r: Insumo) => r.cantidad * (r.unit_cost ?? 0)
  const inventoryValue = insumos.reduce((sum, r) => sum + valueOf(r), 0)
  const topValued = insumos
    .filter((r) => valueOf(r) > 0)
    .sort((a, b) => valueOf(b) - valueOf(a))
    .slice(0, 3)
  const valueByTipo = Object.entries(
    insumos.reduce(
      (acc, r) => {
        acc[r.categoria] = (acc[r.categoria] ?? 0) + valueOf(r)
        return acc
      },
      {} as Record<string, number>,
    ),
  )
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
  const topTipo = valueByTipo[0]

  return (
    <div className="flex flex-col gap-2">
      <div className="flex justify-end">
        <TextAction
          onClick={() => setOpen((o) => !o)}
          icon={
            <Icon
              name="chevron-down"
              size={13}
              className={cn('transition-transform duration-300', open && 'rotate-180')}
            />
          }
        >
          {open ? 'Colapsar resumen' : 'Ver resumen'}
        </TextAction>
      </div>
      <div className="grid grid-cols-3 items-start gap-2.5 md:gap-4 lg:grid-cols-4">
        {loading ? (
          <SkeletonCard tone="info" />
        ) : (
          <StatCard
            tone="info"
            label="Ítems en inventario"
            icon="package"
            value={insumos.length}
            open={open}
          >
            {insumos.length === 0 ? (
              <EmptyNote>Sin insumos</EmptyNote>
            ) : (
              <>
                {topCats.map(([cat, cnt]) => (
                  <Pill key={cat} tone="info" name={cat} detail={cnt} />
                ))}
                <Pill tone="success" name="Stock suficiente" detail={okItems.length} />
              </>
            )}
          </StatCard>
        )}

        {loading ? (
          <SkeletonCard tone="danger" />
        ) : (
          <StatCard
            tone="danger"
            label="Stock crítico"
            icon="triangle-alert"
            value={critItems.length}
            open={open}
          >
            {critItems.length === 0 ? (
              <EmptyNote>Sin insumos críticos</EmptyNote>
            ) : (
              critItems
                .slice(0, 3)
                .map((r) => (
                  <Pill
                    key={r._uuid}
                    tone="danger"
                    name={r.nombre}
                    detail={`${fmtQty(r.cantidad)} ${r.unidad}`}
                  />
                ))
            )}
          </StatCard>
        )}

        {loading ? (
          <SkeletonCard tone="warning" />
        ) : (
          <StatCard
            tone="warning"
            label="Stock bajo"
            icon="package-minus"
            value={bajoItems.length}
            open={open}
          >
            {bajoItems.length === 0 ? (
              <EmptyNote>Sin insumos en stock bajo</EmptyNote>
            ) : (
              bajoItems.slice(0, 3).map((r) => (
                <Pill
                  key={r._uuid}
                  tone="warning"
                  name={r.nombre}
                  detail={
                    <>
                      {fmtQty(r.cantidad)}{' '}
                      <span className="font-normal opacity-60">
                        / {fmtQty(r.minimo)} {r.unidad}
                      </span>
                    </>
                  }
                />
              ))
            )}
          </StatCard>
        )}

        {loading ? (
          <SkeletonCard tone="success" className="max-md:hidden" />
        ) : (
          <StatCard
            tone="success"
            label="Valor del inventario"
            icon="circle-dollar-sign"
            value={`$ ${compactCOP.format(inventoryValue)}`}
            open={open}
            className="max-md:hidden"
          >
            {topValued.length === 0 ? (
              <EmptyNote>Sin insumos con costo unitario</EmptyNote>
            ) : (
              <>
                {topValued.map((r) => (
                  <Pill
                    key={r._uuid}
                    tone="success"
                    name={r.nombre}
                    detail={`$ ${compactCOP.format(valueOf(r))}`}
                  />
                ))}
                {topTipo && (
                  <Pill
                    tone="info"
                    name={`Mayor valor: ${topTipo[0]}`}
                    detail={`$ ${compactCOP.format(topTipo[1])}`}
                  />
                )}
              </>
            )}
          </StatCard>
        )}
      </div>
    </div>
  )
}
