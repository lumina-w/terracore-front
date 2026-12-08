import { useState } from 'react'
import { EmptyState } from '@/components/molecules/empty-state'
import { DonutPlaceholder } from '@/components/molecules/chart-placeholders'
import { DonutChart } from '@/components/molecules/donut-chart'
import { Chip } from '@/components/ui/chip'
import { ChartChipGroup, ChartFilterBar } from '@/components/molecules/chart-filter-bar'
import { capitalize } from '@/lib/chartColors'
import {
  ANIMAL_GROUPINGS,
  animalsListUrl,
  groupAnimals,
  herdTypes,
  type AnimalGrouping,
  type DonutAnimal,
  type DonutGrouping,
} from '@/components/dashboard/animalBreakdown'

const ALL_TYPES = 'Especie'
const typeLabel = (t: string) => (t === 'avicola' ? 'Avícola' : capitalize(t))

/**
 * "Animales activos": the herd as a donut, by type, sex or health. The grouping
 * can be controlled from outside so the card title follows it. Picking a type
 * under "Tipo" breaks that type down by breed, since one type alone is a single
 * full ring. With `onOpenList`, a slice opens the Animales list filtered to it.
 */
export function AnimalDonut({
  animals,
  groupBy: groupByProp,
  onGroupByChange,
  onOpenList,
}: {
  animals: DonutAnimal[]
  groupBy?: AnimalGrouping
  onGroupByChange?: (g: AnimalGrouping) => void
  onOpenList?: (url: string) => void
}) {
  const [ownGroupBy, setOwnGroupBy] = useState<AnimalGrouping>('tipo')
  const [typeFilter, setTypeFilter] = useState<string | null>(null)
  const groupBy = groupByProp ?? ownGroupBy
  const setGroupBy = (g: AnimalGrouping) => {
    setOwnGroupBy(g)
    onGroupByChange?.(g)
  }
  const types = herdTypes(animals)
  const activeType = typeFilter && types.some((t) => t.name === typeFilter) ? typeFilter : null
  const shown = activeType ? animals.filter((a) => a.type === activeType) : animals
  const slicedBy: DonutGrouping = groupBy === 'tipo' && activeType ? 'raza' : groupBy
  const data = groupAnimals(shown, slicedBy)
  const sliceUrl = (name: string) =>
    onOpenList ? animalsListUrl(slicedBy, name, activeType) : null

  const filters = (
    <ChartFilterBar
      // The narrow card needs the tighter gutter to keep the dropdown beside the chips.
      className="pb-3 md:px-4"
      select={{
        ariaLabel: 'Especie',
        value: activeType ? typeLabel(activeType) : ALL_TYPES,
        options: [ALL_TYPES, ...types.map((t) => typeLabel(t.name))],
        onChange: (label) => {
          setTypeFilter(types.find((t) => typeLabel(t.name) === label)?.name ?? null)
        },
        searchPlaceholder: 'Buscar especie…',
      }}
    >
      <ChartChipGroup label="Agrupar por">
        {ANIMAL_GROUPINGS.map((g) => (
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
          icon="beef"
          title="Sin animales registrados"
          description="Aquí verás los animales activos de la finca por tipo, sexo o salud."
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
        key={`${slicedBy}|${activeType ?? ''}`}
        total={shown.length}
        totalLabel="animales"
        size="dashboard"
        slices={data.map((d) => {
          const url = sliceUrl(d.name)
          return {
            ...d,
            ...(url
              ? {
                  selectLabel: `Ver ${d.value} ${capitalize(d.name)} en Animales`,
                  onSelect: () => onOpenList?.(url),
                }
              : {}),
          }
        })}
      />
    </div>
  )
}
