import { useMemo } from 'react'
import { Icon } from '@/components/ui/icon'
import {
  KpiCard,
  KpiCardSkeleton,
  KpiDistribution,
  KpiEmpty,
} from '@/components/molecules/kpi-card'
import { SummaryCards } from '@/components/molecules/summary-cards'
import { ChartTooltip } from '@/components/molecules/chart-tooltip'
import { cropTypeItem } from '@/components/molecules/type-items'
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
const CYCLE_LOOK: Record<CycleKey, { icon: string; chip: string; bar: string }> = {
  abierto: { icon: 'sprout', chip: 'bg-success-100 text-success-foreground', bar: 'bg-success' },
  cosecha_final: { icon: 'wheat', chip: 'bg-info-100 text-info-foreground', bar: 'bg-info' },
  perdida_total: {
    icon: 'circle-x',
    chip: 'bg-destructive-100 text-destructive-900',
    bar: 'bg-destructive',
  },
  renovacion: {
    icon: 'refresh-cw',
    chip: 'bg-warning-100 text-warning-foreground',
    bar: 'bg-warning',
  },
  otro: {
    icon: 'circle-dashed',
    chip: 'bg-muted text-muted-foreground',
    bar: 'bg-muted-foreground',
  },
}

export interface CropsSummaryCardsProps {
  crops: Crop[]
  loading: boolean
}

/** The summary strip of Cultivos, on the shared summary cards. */
export function CropsSummaryCards({ crops, loading }: CropsSummaryCardsProps) {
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
    return {
      byType,
      haByType,
      byCycle,
      hectares,
      lost: Math.round(lost * 100) / 100,
      open,
    }
  }, [crops])

  const total = stats.open
  const all = crops.length
  const closed = all - stats.open

  return (
    <SummaryCards
      columns={3}
      tiles={[
        { value: loading ? '…' : total, label: 'En curso' },
        { value: loading ? '…' : fmtHa(stats.hectares), label: 'Hectáreas' },
        { value: loading ? '…' : closed, label: 'Cerrados' },
      ]}
    >
      {(open) =>
        loading ? (
          <>
            <KpiCardSkeleton />
            <KpiCardSkeleton />
            <KpiCardSkeleton />
          </>
        ) : (
          <>
            <KpiCard
              label="Cultivos en curso"
              icon={<Icon name="sprout" size={20} />}
              value={total}
              sub={`en curso · ${closed} ${closed === 1 ? 'cerrado' : 'cerrados'}`}
            >
              <KpiDistribution
                label="Cultivos en curso por tipo"
                open={open}
                empty={<KpiEmpty>Ningún cultivo en curso</KpiEmpty>}
                note="Solo cuenta los ciclos en curso de la lista: un ciclo cerrado sale del conteo."
                items={CROP_TYPES.map((t) => {
                  const ofType = crops.filter((crop) => !isCropClosed(crop) && crop.type === t)
                  return cropTypeItem(
                    t,
                    stats.byType[t] ?? 0,
                    stats.byType[t] ?? 0,
                    <ChartTooltip
                      title={`Ciclos de ${CROP_TYPE_LABEL[t]}`}
                      rows={ofType.slice(0, 6).map((crop) => ({
                        label: crop.name || CROP_TYPE_LABEL[t],
                        value: `${fmtHa(activeArea(crop))} ha · ${crop.location || 'Sin ubicación'}`,
                      }))}
                    />,
                  )
                })}
              />
            </KpiCard>

            <KpiCard
              label="Ciclos de los cultivos"
              icon={<Icon name="activity" size={20} />}
              value={all}
              sub={`ciclos · ${total} en curso`}
            >
              <KpiDistribution
                label="Distribución por ciclo"
                open={open}
                empty={<KpiEmpty>Ningún ciclo de cultivo registrado</KpiEmpty>}
                note="Todos los cultivos de la lista, en curso y cerrados, por cómo terminó su ciclo."
                items={CYCLE_KEYS.map((k) => ({
                  key: k,
                  label: CYCLE_LABEL[k],
                  count: stats.byCycle[k] ?? 0,
                  icon: <Icon name={CYCLE_LOOK[k].icon} size={15} />,
                  chipClass: CYCLE_LOOK[k].chip,
                  barClass: CYCLE_LOOK[k].bar,
                  tooltip: (
                    <ChartTooltip
                      title={CYCLE_LABEL[k]}
                      rows={crops
                        .filter((crop) => (crop.close_reason ?? 'abierto') === k)
                        .slice(0, 6)
                        .map((crop) => ({
                          label: crop.name || CROP_TYPE_LABEL[crop.type],
                          value: `${CROP_TYPE_LABEL[crop.type]} · ${crop.location || 'Sin ubicación'}`,
                        }))}
                    />
                  ),
                }))}
              />
            </KpiCard>

            <KpiCard
              label="Área en producción"
              icon={<Icon name="map" size={20} />}
              value={
                <>
                  {fmtHa(stats.hectares)}
                  <span className="ml-1.5 text-md font-medium tracking-normal text-muted-foreground">
                    ha
                  </span>
                </>
              }
              sub={`hectáreas · ${fmtHa(stats.lost)} ha de pérdidas parciales`}
              subEmpty={stats.hectares === 0}
            >
              <KpiDistribution
                label="Hectáreas por tipo"
                open={open}
                empty={<KpiEmpty>Ninguna hectárea en producción</KpiEmpty>}
                note="Área de los ciclos en curso, sin las hectáreas de sus pérdidas parciales."
                items={CROP_TYPES.map((t) => {
                  const ofType = crops.filter((crop) => !isCropClosed(crop) && crop.type === t)
                  return cropTypeItem(
                    t,
                    `${fmtHa(stats.haByType[t] ?? 0)} ha`,
                    stats.haByType[t] ?? 0,
                    <ChartTooltip
                      title={`Área de ${CROP_TYPE_LABEL[t]}`}
                      rows={ofType.slice(0, 6).map((crop) => ({
                        label: crop.name || CROP_TYPE_LABEL[t],
                        value: `${fmtHa(activeArea(crop))} ha · ${crop.location || 'Sin ubicación'}`,
                      }))}
                    />,
                  )
                })}
              />
            </KpiCard>
          </>
        )
      }
    </SummaryCards>
  )
}
