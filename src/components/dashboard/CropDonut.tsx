import { useState } from 'react'
import { EmptyState } from '@/components/molecules/empty-state'
import { DonutPlaceholder } from '@/components/molecules/chart-placeholders'
import { DonutChart } from '@/components/molecules/donut-chart'
import { ChartChipGroup, ChartFilterBar } from '@/components/molecules/chart-filter-bar'
import { Chip } from '@/components/ui/chip'
import { fmtHa } from '@/features/cultivos/types'
import {
  CROP_GROUPINGS,
  cropTypeLabel,
  cropTypes,
  groupCrops,
  type CropGrouping,
  type DonutCrop,
} from '@/components/dashboard/cropBreakdown'

const ALL_TYPES = 'Tipo de cultivo'

/**
 * "Cultivos": the crops as a donut, by type, hectares or cycle, the sibling of
 * the animals donut. The grouping can be controlled from outside so the card
 * title follows it. Picking a type breaks it down by what is planted.
 */
export function CropDonut({
  crops,
  groupBy: groupByProp,
  onGroupByChange,
}: {
  crops: DonutCrop[]
  groupBy?: CropGrouping
  onGroupByChange?: (g: CropGrouping) => void
}) {
  const [ownGroupBy, setOwnGroupBy] = useState<CropGrouping>('tipo')
  const [typeFilter, setTypeFilter] = useState<string | null>(null)
  const groupBy = groupByProp ?? ownGroupBy
  const setGroupBy = (g: CropGrouping) => {
    setOwnGroupBy(g)
    onGroupByChange?.(g)
  }
  const types = cropTypes(crops)
  const activeType = typeFilter && types.includes(typeFilter) ? typeFilter : null
  const data = groupCrops(crops, groupBy, activeType)
  const sum = data.reduce((s, d) => s + d.value, 0)
  const area = groupBy === 'area'

  const filters = (
    <ChartFilterBar
      // The narrow card needs the tighter gutter to keep the dropdown beside the chips.
      className="pb-3 md:px-4"
      select={{
        ariaLabel: 'Tipo de cultivo',
        value: activeType ? cropTypeLabel(activeType) : ALL_TYPES,
        options: [ALL_TYPES, ...types.map(cropTypeLabel)],
        onChange: (label) => setTypeFilter(types.find((t) => cropTypeLabel(t) === label) ?? null),
        searchPlaceholder: 'Buscar tipo…',
      }}
    >
      <ChartChipGroup label="Agrupar por">
        {CROP_GROUPINGS.map((g) => (
          <Chip key={g.value} active={groupBy === g.value} onClick={() => setGroupBy(g.value)}>
            {g.label}
          </Chip>
        ))}
      </ChartChipGroup>
    </ChartFilterBar>
  )

  if (data.length === 0) {
    return (
      <div className="flex flex-1 flex-col">
        {filters}
        <EmptyState
          icon="sprout"
          title={crops.length === 0 ? 'Sin cultivos registrados' : 'Ningún ciclo en curso'}
          description="Aquí verás los cultivos de la finca por tipo, hectáreas o ciclo."
          illustration={<DonutPlaceholder />}
          className="flex-1 justify-center"
        />
      </div>
    )
  }

  return (
    <div className="flex flex-1 flex-col">
      {filters}
      <DonutChart
        // A new grouping is a new chart: nothing stays hovered from the last one.
        key={`${groupBy}|${activeType ?? ''}`}
        total={area ? fmtHa(sum) : sum}
        totalLabel={area ? 'hectáreas' : groupBy === 'ciclo' ? 'cultivos' : 'en curso'}
        size="dashboard"
        formatValue={area ? (n) => `${fmtHa(n)} ha` : undefined}
        slices={data}
      />
    </div>
  )
}
