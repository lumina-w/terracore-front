import { useMemo, useState } from 'react'
import { Collapse } from '@/components/molecules/collapse'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { TextAction } from '@/components/ui/text-action'
import { SummaryCard } from '@/components/molecules/summary-card'
import {
  CROP_STATUSES,
  CROP_STATUS_LABEL,
  CROP_TYPES,
  CROP_TYPE_LABEL,
  fmtHa,
  type Crop,
  type CropStatus,
} from '@/features/cultivos/types'

const STATUS_DOT: Record<CropStatus, string> = {
  activo: 'bg-success',
  cosechado: 'bg-info',
  perdido: 'bg-destructive',
  otro: 'bg-muted-foreground',
}

function SummarySkeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-3.5 rounded-xl border border-border bg-white px-5 py-[18px]">
      <div className="h-3.5 w-28 rounded bg-muted" />
      <div className="h-[30px] w-14 rounded bg-muted" />
      <div className="flex flex-wrap gap-1.5">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-5 w-16 rounded-pill bg-muted" />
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

  const stats = useMemo(() => {
    const byType: Record<string, number> = {}
    const haByType: Record<string, number> = {}
    const byStatus: Record<string, number> = {}
    let hectares = 0
    for (const c of crops) {
      const ha = Number(c.area_hectares) || 0
      byType[c.type] = (byType[c.type] ?? 0) + 1
      haByType[c.type] = (haByType[c.type] ?? 0) + ha
      byStatus[c.status] = (byStatus[c.status] ?? 0) + 1
      hectares += ha
    }
    return { byType, haByType, byStatus, hectares }
  }, [crops])

  const total = crops.length
  const statusSegments = CROP_STATUSES.filter((s) => (stats.byStatus[s] ?? 0) > 0)
  const lost = stats.byStatus.perdido ?? 0

  return (
    <div className="flex flex-col gap-2">
      {/* Mobile: three compact tiles */}
      <div className="grid grid-cols-3 gap-2 md:hidden">
        <MobileTile value={loading ? '…' : total} label="Total" />
        <MobileTile value={loading ? '…' : fmtHa(stats.hectares)} label="Hectáreas" />
        <MobileTile value={loading ? '…' : lost} label="Perdidos" tone="error" />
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
            label="Total de cultivos"
            icon={<Icon name="sprout" size={18} />}
            value={total}
          >
            <Collapse open={open}>
              {total === 0 ? (
                <EmptyNote>No hay cultivos registrados</EmptyNote>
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
          <SummaryCard label="Estado de los cultivos" icon={<Icon name="activity" size={18} />}>
            {total === 0 ? (
              <EmptyNote>No hay cultivos registrados</EmptyNote>
            ) : (
              <Collapse open={open}>
                <>
                  <div
                    className="flex h-2.5 gap-0.5 overflow-hidden rounded-pill"
                    role="img"
                    aria-label="Distribución por estado"
                  >
                    {statusSegments.map((s) => (
                      <span key={s} className={STATUS_DOT[s]} style={{ flex: stats.byStatus[s] }} />
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
                    {statusSegments.map((s) => (
                      <span key={s} className="flex items-center gap-1.5">
                        <span className={cn('size-2 rounded-pill', STATUS_DOT[s])} />
                        {CROP_STATUS_LABEL[s]}
                        <strong className="ml-auto font-semibold text-foreground">
                          {stats.byStatus[s]}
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
            label="Área sembrada"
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
                <EmptyNote>No hay cultivos registrados</EmptyNote>
              ) : (
                <div className="flex flex-wrap gap-1.5 text-xs">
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
