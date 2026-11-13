import { useMemo, useState } from 'react'
import { Collapse } from '@/components/molecules/collapse'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { TextAction } from '@/components/ui/text-action'
import { SummaryCard } from '@/components/molecules/summary-card'
import {
  CLOSE_REASONS,
  CLOSE_REASON_LABEL,
  CROP_TYPES,
  CROP_TYPE_LABEL,
  activeArea,
  fmtHa,
  isCropClosed,
  lostArea,
  type CloseReason,
  type Crop,
} from '@/features/cultivos/types'

/** The cycle of a crop: still open, or how it ended. */
type CycleKey = 'abierto' | CloseReason
const CYCLE_KEYS: CycleKey[] = ['abierto', ...CLOSE_REASONS]
const CYCLE_LABEL: Record<CycleKey, string> = { abierto: 'En curso', ...CLOSE_REASON_LABEL }
const CYCLE_DOT: Record<CycleKey, string> = {
  abierto: 'bg-success',
  cosecha_final: 'bg-info',
  perdida_total: 'bg-destructive',
  renovacion: 'bg-warning',
  otro: 'bg-muted-foreground',
}

function SummarySkeleton() {
  return (
    <div className="flex flex-col gap-3.5 rounded-xl border border-border bg-white px-5 py-[18px]">
      <div className="h-3.5 w-28 rounded tc-skeleton" />
      <div className="h-[30px] w-14 rounded tc-skeleton" />
      <div className="flex flex-wrap gap-1.5">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-5 w-16 rounded-pill tc-skeleton" />
        ))}
      </div>
    </div>
  )
}

function EmptyNote({ children }: { children: React.ReactNode }) {
  return <span className="text-xs italic text-muted-foreground">{children}</span>
}

function MobileTile({
  value,
  label,
  tone,
}: {
  value: React.ReactNode
  label: string
  tone?: 'error' | 'accent'
}) {
  return (
    <div
      className={cn(
        'flex flex-col gap-0.5 rounded-xl border px-3 py-2.5',
        tone === 'accent' ? 'border-accent-100 bg-accent-50' : 'border-border bg-white',
      )}
    >
      <span
        className={cn(
          'text-xl font-bold tabular-nums',
          tone === 'error' && 'text-destructive-900',
          tone === 'accent' && 'text-accent-900',
        )}
      >
        {value}
      </span>
      <span
        className={cn('text-2xs', tone === 'accent' ? 'text-accent-800' : 'text-muted-foreground')}
      >
        {label}
      </span>
    </div>
  )
}

export interface CropsSummaryCardsProps {
  crops: Crop[]
  loading: boolean
}

/**
 * The summary strip of Cultivos, laid out like `AnimalsSummaryCards`: three
 * compact tiles on mobile, three cards on desktop with a "Colapsar resumen"
 * toggle.
 */
export function CropsSummaryCards({ crops, loading }: CropsSummaryCardsProps) {
  const [open, setOpen] = useState(true)

  // Counts and hectares are of the open cycles: a closed crop keeps its row but
  // is no longer planted, and a partial loss takes its hectares out.
  const stats = useMemo(() => {
    const byType: Record<string, number> = {}
    const haByType: Record<string, number> = {}
    const byCycle: Record<string, number> = {}
    let hectares = 0
    let lost = 0
    let open = 0
    for (const c of crops) {
      const key: CycleKey = c.close_reason ?? 'abierto'
      byCycle[key] = (byCycle[key] ?? 0) + 1
      if (isCropClosed(c)) continue
      open += 1
      const ha = activeArea(c)
      byType[c.type] = (byType[c.type] ?? 0) + 1
      haByType[c.type] = (haByType[c.type] ?? 0) + ha
      hectares += ha
      lost += lostArea(c)
    }
    return { byType, haByType, byCycle, hectares, lost: Math.round(lost * 100) / 100, open }
  }, [crops])

  const total = stats.open
  const all = crops.length
  const cycleSegments = CYCLE_KEYS.filter((k) => (stats.byCycle[k] ?? 0) > 0)
  const closed = all - stats.open

  return (
    <div className="flex flex-col gap-2">
      {/* Mobile: three compact tiles */}
      <div className="grid grid-cols-3 gap-2 md:hidden">
        <MobileTile value={loading ? '…' : total} label="En curso" />
        <MobileTile value={loading ? '…' : fmtHa(stats.hectares)} label="Hectáreas" />
        <MobileTile value={loading ? '…' : closed} label="Cerrados" />
      </div>

      {/* Desktop: full summary cards */}
      <div className="flex justify-end max-md:hidden">
        <TextAction
          onClick={() => setOpen((o) => !o)}
          icon={
            <Icon
              name="chevron-down"
              size={13}
              className={cn('transition-transform duration-300', open && 'rotate-180')}
            />
          }
          className="text-xs"
        >
          {open ? 'Colapsar resumen' : 'Ver resumen'}
        </TextAction>
      </div>
      <div className="grid grid-cols-1 gap-4 max-md:hidden md:grid-cols-3">
        {/* Card 1: total + por tipo */}
        {loading ? (
          <SummarySkeleton />
        ) : (
          <SummaryCard
            label="Cultivos en curso"
            icon={<Icon name="sprout" size={18} />}
            value={total}
          >
            <Collapse open={open}>
              {total === 0 ? (
                <EmptyNote>
                  {all === 0 ? 'No hay cultivos registrados' : 'Ningún ciclo en curso'}
                </EmptyNote>
              ) : (
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {CROP_TYPES.filter((t) => (stats.byType[t] ?? 0) > 0).map((t) => (
                    <span
                      key={t}
                      className="rounded-pill bg-muted px-[9px] py-[3px] text-muted-foreground"
                    >
                      {CROP_TYPE_LABEL[t]}{' '}
                      <strong className="font-semibold text-foreground">{stats.byType[t]}</strong>
                    </span>
                  ))}
                </div>
              )}
            </Collapse>
          </SummaryCard>
        )}

        {/* Card 2: por estado */}
        {loading ? (
          <SummarySkeleton />
        ) : (
          <SummaryCard label="Ciclos de los cultivos" icon={<Icon name="activity" size={18} />}>
            {all === 0 ? (
              <EmptyNote>No hay cultivos registrados</EmptyNote>
            ) : (
              <Collapse open={open}>
                <>
                  <div
                    className="flex h-2.5 gap-0.5 overflow-hidden rounded-pill"
                    role="img"
                    aria-label="Distribución por ciclo"
                  >
                    {cycleSegments.map((k) => (
                      <span key={k} className={CYCLE_DOT[k]} style={{ flex: stats.byCycle[k] }} />
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
                    {cycleSegments.map((k) => (
                      <span key={k} className="flex items-center gap-1.5">
                        <span className={cn('size-2 rounded-pill', CYCLE_DOT[k])} />
                        {CYCLE_LABEL[k]}
                        <strong className="ml-auto font-semibold text-foreground">
                          {stats.byCycle[k]}
                        </strong>
                      </span>
                    ))}
                  </div>
                </>
              </Collapse>
            )}
          </SummaryCard>
        )}

        {/* Card 3: hectáreas sembradas */}
        {loading ? (
          <SummarySkeleton />
        ) : (
          <SummaryCard
            label="Área en producción"
            icon={<Icon name="map" size={18} />}
            value={
              <>
                {fmtHa(stats.hectares)}
                <span className="ml-1.5 text-md font-medium tracking-normal text-muted-foreground">
                  ha
                </span>
              </>
            }
          >
            <Collapse open={open}>
              {total === 0 ? (
                <EmptyNote>
                  {all === 0 ? 'No hay cultivos registrados' : 'Ningún ciclo en curso'}
                </EmptyNote>
              ) : (
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {stats.lost > 0 && (
                    <span className="rounded-pill bg-destructive-50 px-[9px] py-[3px] text-destructive-700">
                      Pérdidas parciales{' '}
                      <strong className="font-semibold">{fmtHa(stats.lost)} ha</strong>
                    </span>
                  )}
                  {CROP_TYPES.filter((t) => (stats.haByType[t] ?? 0) > 0).map((t) => (
                    <span
                      key={t}
                      className="rounded-pill bg-muted px-[9px] py-[3px] text-muted-foreground"
                    >
                      {CROP_TYPE_LABEL[t]}{' '}
                      <strong className="font-semibold text-foreground">
                        {fmtHa(stats.haByType[t])} ha
                      </strong>
                    </span>
                  ))}
                </div>
              )}
            </Collapse>
          </SummaryCard>
        )}
      </div>
    </div>
  )
}
