import { useEffect, useState } from 'react'
import {
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts'
import { useLiveQuery } from 'dexie-react-hooks'
import { readSnapshot } from '@/lib/localMetrics'
import { todayInBogota } from '@/lib/dates'
import { useActiveFacility } from '@/context/facility-context'
import { scopedToFacility } from '@/features/facilities/facilitiesService'
import type { LoteProd } from '@/features/produccion/types'
import { EmptyState } from '@/components/molecules/empty-state'
import { Chip } from '@/components/ui/chip'
import { ChartChipGroup, ChartFilterBar } from '@/components/molecules/chart-filter-bar'
import { BarChartPlaceholder } from '@/components/molecules/chart-placeholders'
import { ChartTooltip } from '@/components/molecules/chart-tooltip'
import { ChartLegend } from '@/components/molecules/chart-legend'
import { Notice } from '@/components/molecules/notice'
import { ChartSkeleton } from '@/components/ui/skeleton'
import { capitalize, chartColor } from '@/lib/chartColors'
import {
  CONSUMPTION_PERIODS,
  batchesInPeriod,
  consumedCategories,
  consumedSupplies,
  type ConsumptionPeriod,
  type ConsumptionSupply,
} from '@/components/dashboard/supplyConsumption'

interface BarEntry {
  label: string
  quantity: number
  unit?: string
}

interface RawBatch {
  id: string
  batch_code: string
  date: string
  supplies_used: { name: string; quantity: number; unit: string }[]
  product_type: string
  quantity: string
  unit: string
  responsible: string
  hours_worked: string | null
  cost: string | null
  notes: string
  sale_price?: string | null
}

const ALL_BATCHES = 'Lote'

function BarTooltip({
  active,
  payload,
}: {
  active?: boolean
  payload?: { value?: number; payload: BarEntry }[]
}) {
  if (!active || !payload?.length) return null
  const entry = payload[0]
  return (
    <ChartTooltip
      title={capitalize(entry.payload.label)}
      rows={[
        {
          label: 'Consumido',
          value: `${entry.value?.toLocaleString() ?? 0} ${entry.payload.unit ?? 'unidades'}`,
        },
      ]}
    />
  )
}

/**
 * "Consumo de insumos". The period can be controlled from outside so the card
 * title follows it.
 */
export function SuppliesBarChart({
  period: periodProp,
  onPeriodChange,
}: {
  period?: ConsumptionPeriod
  onPeriodChange?: (p: ConsumptionPeriod) => void
} = {}) {
  const { facilityId } = useActiveFacility()
  const [supplies, setSupplies] = useState<ConsumptionSupply[]>([])
  const [allLotes, setAllLotes] = useState<LoteProd[]>([])
  const [selectedLote, setSelectedLote] = useState<string>('todos')
  const [ownPeriod, setOwnPeriod] = useState<ConsumptionPeriod>('30')
  const period = periodProp ?? ownPeriod
  const setPeriod = (p: ConsumptionPeriod) => {
    setOwnPeriod(p)
    onPeriodChange?.(p)
  }
  const [category, setCategory] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  // From Dexie, like the rest of the panel: the same figures offline, and what
  // was done offline is already in them.
  const snapshot = useLiveQuery(() => readSnapshot(), [])
  useEffect(() => {
    setSelectedLote('todos')
  }, [facilityId])
  useEffect(() => {
    if (!snapshot) return
    setSupplies(
      (scopedToFacility(snapshot.supplies, facilityId) as Record<string, unknown>[]).map((s) => ({
        id: String(s.id ?? ''),
        name: String(s.name ?? ''),
        category: String(s.category ?? 'otro'),
      })),
    )
    const mapped: LoteProd[] =
      // A voided batch gave its supplies back on the server: it consumed nothing.
      (
        scopedToFacility(
          snapshot.batches.filter((b) => !b.voided_at),
          facilityId,
        ) as unknown as RawBatch[]
      ).map((b) => ({
        _uuid: b.id,
        id: b.batch_code,
        fecha: b.date,
        producto: b.product_type,
        cantidad: Number(b.quantity ?? 0),
        unidad: b.unit,
        suppliesUsed: b.supplies_used ?? [],
        responsable: b.responsible,
        horas: b.hours_worked != null ? Number(b.hours_worked) : null,
        costo: b.cost != null ? Number(b.cost) : null,
        notas: b.notes,
        sale_price: b.sale_price != null ? Number(b.sale_price) : null,
      }))
    setAllLotes(mapped.sort((a, b) => (a.id ?? '').localeCompare(b.id ?? '')))
    setLoading(false)
    setError(false)
  }, [snapshot, facilityId])

  const days = CONSUMPTION_PERIODS.find((p) => p.value === period)?.days ?? 30
  const lotes = batchesInPeriod(
    allLotes.map((l) => ({ ...l, date: l.fecha })),
    todayInBogota(),
    days,
  )
  // The picker shows each batch as its code and product, so the search finds either.
  const loteOptions = lotes.map((l) => ({
    uuid: l._uuid,
    label: l.producto ? `${l.id}: ${l.producto}` : l.id,
  }))
  const lote = selectedLote === 'todos' ? null : lotes.find((l) => l._uuid === selectedLote)
  // Consumption, not stock: what the batches of the period (or the chosen one) used.
  const consumed = consumedSupplies(
    (lote ? [lote] : lotes).map((l) => ({ date: l.date, supplies_used: l.suppliesUsed })),
    supplies,
  )
  const categories = consumedCategories(consumed)
  // One category at a time, so a bar in kg never shares the axis with one in vials.
  const activeCategory =
    category && categories.some((c) => c.category === category)
      ? category
      : (categories[0]?.category ?? null)
  const chartData: BarEntry[] = consumed.filter((b) => b.category === activeCategory)

  useEffect(() => {
    if (selectedLote !== 'todos' && !lotes.some((l) => l._uuid === selectedLote)) {
      setSelectedLote('todos')
    }
  }, [lotes, selectedLote])

  if (loading) return <ChartSkeleton label="Cargando consumo de insumos…" />

  if (error) {
    return (
      <Notice tone="error" className="mx-5 my-6">
        Error al cargar datos de insumos.
      </Notice>
    )
  }

  return (
    <div className="flex flex-col" style={{ minHeight: 360 }}>
      <ChartFilterBar
        className="pb-1"
        select={{
          ariaLabel: 'Lote',
          value:
            selectedLote === 'todos'
              ? ALL_BATCHES
              : (loteOptions.find((o) => o.uuid === selectedLote)?.label ?? ALL_BATCHES),
          options: [ALL_BATCHES, ...loteOptions.map((o) => o.label)],
          onChange: (label) =>
            setSelectedLote(loteOptions.find((o) => o.label === label)?.uuid ?? 'todos'),
          searchPlaceholder: 'Buscar lote…',
        }}
      >
        <ChartChipGroup label="Periodo">
          {CONSUMPTION_PERIODS.map((p) => (
            <Chip key={p.value} active={period === p.value} onClick={() => setPeriod(p.value)}>
              {p.label}
            </Chip>
          ))}
        </ChartChipGroup>
        {categories.length > 1 && (
          <ChartChipGroup label="Categoría">
            {categories.map((c) => (
              <Chip
                key={c.category}
                active={activeCategory === c.category}
                count={c.count}
                onClick={() => setCategory(c.category)}
              >
                {capitalize(c.category)}
              </Chip>
            ))}
          </ChartChipGroup>
        )}
      </ChartFilterBar>

      {chartData.length === 0 ? (
        <EmptyState
          icon="package"
          title="Sin consumo registrado"
          description={
            selectedLote === 'todos'
              ? `Aquí verás los insumos que usaron los lotes de producción de los últimos ${days} días.`
              : 'Aquí verás los insumos que usó este lote.'
          }
          illustration={<BarChartPlaceholder />}
          className="flex-1 justify-center"
        />
      ) : (
        <>
          <div className="h-[240px] px-5 pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 4 }}>
                <CartesianGrid stroke="var(--color-muted)" vertical={false} />
                <XAxis dataKey="label" tick={false} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: 'var(--color-muted-foreground)', dx: 4 }}
                  axisLine={false}
                  tickLine={false}
                  width={72}
                  tickFormatter={(v: number) => v.toLocaleString('es-CO')}
                />
                <Tooltip
                  content={<BarTooltip />}
                  cursor={{ fill: 'var(--color-muted)', opacity: 0.6 }}
                />
                <Bar dataKey="quantity" radius={[8, 8, 3, 3]}>
                  {chartData.map((_, i) => (
                    <Cell key={i} fill={chartColor(i)} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <ChartLegend
            className="gap-x-4 px-5 pb-4"
            items={chartData.map((entry, i) => ({
              key: `${entry.label}|${entry.unit ?? ''}`,
              label: capitalize(entry.label),
              color: chartColor(i),
            }))}
          />
        </>
      )}
    </div>
  )
}
