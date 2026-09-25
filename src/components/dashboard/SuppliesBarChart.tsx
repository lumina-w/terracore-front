import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Check, Search } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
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
import { fetchWithAuth, fetchAllPages } from '@/services/auth'
import { useActiveFacility } from '@/context/facility-context'
import { withFacility } from '@/features/facilities/facilitiesService'
import type { LoteProd } from '@/features/produccion/types'

function dateToday(): string {
  return new Date().toISOString().slice(0, 10)
}

function dateMonthAgo(): string {
  const d = new Date()
  d.setMonth(d.getMonth() - 1)
  return d.toISOString().slice(0, 10)
}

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

const BAR_COLORS = [
  '#059669',
  '#2563EB',
  '#D97706',
  '#7C3AED',
  '#DC2626',
  '#0891B2',
  '#65A30D',
  '#DB2777',
  '#EA580C',
  '#4F46E5',
  '#0D9488',
  '#B45309',
]

function SkeletonChart() {
  return (
    <div className="px-4 py-4 flex items-end gap-2" style={{ height: 300 }}>
      {[80, 120, 60, 140, 90, 110].map((h, i) => (
        <div key={i} className="flex-1 bg-muted animate-pulse rounded-t" style={{ height: h }} />
      ))}
    </div>
  )
}

function BarTooltip({
  active,
  payload,
}: {
  active?: boolean
  payload?: { value?: number; payload: BarEntry }[]
}) {
  if (!active || !payload?.length) return null
  const entry = payload[0]
  const unit = entry.payload.unit
  return (
    <div
      style={{
        background: '#0F3D2A',
        borderRadius: 8,
        padding: '8px 12px 10px',
        boxShadow: '0 4px 20px rgba(0,0,0,0.35)',
        fontFamily: 'var(--font-sans)',
      }}
    >
      <p
        style={{
          fontSize: 10,
          fontWeight: 600,
          color: 'rgba(255,255,255,0.55)',
          textTransform: 'uppercase',
          letterSpacing: '0.06em',
          marginBottom: 4,
        }}
      >
        {entry.payload.label.charAt(0).toUpperCase() + entry.payload.label.slice(1)}
      </p>
      <p style={{ fontSize: 15, fontWeight: 700, color: '#fff', margin: 0 }}>
        {entry.value?.toLocaleString()}{' '}
        <span style={{ fontSize: 11, fontWeight: 400, color: 'rgba(255,255,255,0.7)' }}>
          {unit ?? 'unidades'}
        </span>
      </p>
    </div>
  )
}

export function SuppliesBarChart() {
  const { facilityId } = useActiveFacility()
  const [statsData, setStatsData] = useState<BarEntry[] | null>(null)
  const [lotes, setLotes] = useState<LoteProd[]>([])
  const [selectedLote, setSelectedLote] = useState<string>('todos')
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const dropRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (dropRef.current && !dropRef.current.contains(e.target as Node)) {
        setOpen(false)
        setSearch('')
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  useEffect(() => {
    setLoading(true)
    setError(false)
    setSelectedLote('todos')
    // Both sources follow the active facility, or neither would: a chart that
    // silently mixed a scoped stat with an unscoped one would misreport the
    // consumo total for the sede on screen. `supplies/stats/` ignores
    // `?facility=` until the Inventario (back) task lands it; DRF drops
    // unknown query params, so this stays a harmless no-op until then.
    Promise.all([
      fetchWithAuth(withFacility('/api/v1/inventory/supplies/stats/', facilityId)).then((r) =>
        r.ok ? r.json() : Promise.reject(),
      ),
      fetchAllPages<RawBatch>(
        withFacility(
          `/api/v1/production/batches/?date__gte=${dateMonthAgo()}&date__lte=${dateToday()}`,
          facilityId,
        ),
      ),
    ])
      .then(([stats, raw]) => {
        const formatted: BarEntry[] = (stats.categories as string[]).map(
          (cat: string, idx: number) => ({
            label: cat,
            quantity: (stats.data as number[])[idx],
          }),
        )
        setStatsData(formatted)

        const mapped: LoteProd[] = raw.map((b) => ({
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
        setLotes(mapped.sort((a, b) => a.id.localeCompare(b.id)))
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false))
  }, [facilityId])

  const chartData: BarEntry[] = (() => {
    if (selectedLote === 'todos') return statsData ?? []
    const lote = lotes.find((l) => l._uuid === selectedLote)
    if (!lote) return []
    return lote.suppliesUsed.map((s) => ({
      label: s.name,
      quantity: s.quantity,
      unit: s.unit,
    }))
  })()

  if (loading) return <SkeletonChart />

  if (error) {
    return (
      <div className="px-5 py-6 text-sm text-destructive-900">
        Error al cargar datos de insumos.
      </div>
    )
  }

  return (
    <div className="flex flex-col" style={{ height: 320 }}>
      <div className="flex items-center justify-end px-4 pt-3 pb-1">
        <div className="relative" ref={dropRef}>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className={cn(
              'h-[30px] pl-3 pr-7 rounded-full border text-xs font-semibold cursor-pointer',
              'focus:outline-none transition-[border-color,box-shadow] duration-[120ms]',
              open
                ? 'bg-primary-100 border-primary text-primary-800'
                : 'bg-card border-border text-muted-foreground hover:border-border/80',
            )}
          >
            {selectedLote === 'todos'
              ? 'Todos los lotes'
              : (lotes.find((l) => l._uuid === selectedLote)?.id ?? 'Todos los lotes')}
          </button>
          <ChevronDown
            size={11}
            className={cn(
              'pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 transition-transform duration-[120ms]',
              open ? 'rotate-180 text-primary-700' : 'text-muted-foreground',
            )}
          />

          {open && (
            <div className="absolute top-full right-0 mt-1.5 z-40 w-64 bg-card border border-border rounded-md shadow-lg overflow-hidden">
              <div className="p-2 border-b border-border">
                <div className="relative">
                  <Search
                    size={12}
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                  />
                  <input
                    autoFocus
                    type="text"
                    placeholder="Buscar lote…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full h-[28px] pl-7 pr-2.5 rounded-md border border-border bg-muted/50 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring transition-[border-color,box-shadow] duration-[120ms]"
                  />
                </div>
              </div>
              <div className="max-h-52 overflow-y-auto p-1.5 flex flex-col gap-0.5">
                {(() => {
                  const q = search.toLowerCase()
                  const filtered = [
                    { _uuid: 'todos', id: 'Todos los lotes', producto: '' },
                    ...lotes.filter(
                      (l) => l.id.toLowerCase().includes(q) || l.producto.toLowerCase().includes(q),
                    ),
                  ]
                  if (filtered.length === 1 && q)
                    return (
                      <p className="text-xs text-muted-foreground px-2.5 py-3 text-center">
                        Sin resultados
                      </p>
                    )
                  return filtered.map((l) => (
                    <button
                      key={l._uuid}
                      type="button"
                      onClick={() => {
                        setSelectedLote(l._uuid)
                        setOpen(false)
                        setSearch('')
                      }}
                      className={cn(
                        'flex items-center justify-between gap-2 w-full text-left px-2.5 py-1.5 rounded-md text-xs cursor-pointer transition-colors duration-[100ms]',
                        selectedLote === l._uuid
                          ? 'bg-primary-100 text-primary-800 font-semibold'
                          : 'text-foreground hover:bg-muted',
                      )}
                    >
                      <span className="truncate">
                        {l.id}
                        {l.producto ? ` — ${l.producto}` : ''}
                      </span>
                      {selectedLote === l._uuid && (
                        <Check size={12} className="shrink-0 text-primary-700" />
                      )}
                    </button>
                  ))
                })()}
              </div>
            </div>
          )}
        </div>
      </div>

      {chartData.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 py-8">
          <Icon name="package" size={22} strokeWidth={1.5} className="text-muted-foreground/40" />
          <svg width="220" height="80" viewBox="0 0 220 80">
            <line x1="20" y1="8" x2="20" y2="68" stroke="var(--color-border)" strokeWidth="1.5" />
            <line x1="20" y1="68" x2="215" y2="68" stroke="var(--color-border)" strokeWidth="1.5" />
            <line
              x1="20"
              y1="28"
              x2="215"
              y2="28"
              stroke="var(--color-border)"
              strokeWidth="0.75"
              strokeDasharray="4 3"
            />
            <line
              x1="20"
              y1="48"
              x2="215"
              y2="48"
              stroke="var(--color-border)"
              strokeWidth="0.75"
              strokeDasharray="4 3"
            />
            <rect x="33" y="38" width="20" height="30" rx="2" fill="var(--color-border)" />
            <rect x="66" y="20" width="20" height="48" rx="2" fill="var(--color-border)" />
            <rect x="99" y="48" width="20" height="20" rx="2" fill="var(--color-border)" />
            <rect x="132" y="30" width="20" height="38" rx="2" fill="var(--color-border)" />
            <rect x="165" y="42" width="20" height="26" rx="2" fill="var(--color-border)" />
          </svg>
          <p className="text-xs text-center text-muted-foreground leading-relaxed max-w-50">
            {selectedLote === 'todos'
              ? 'Distribución de insumos consumidos por categoría'
              : 'Este lote no registra insumos consumidos'}
          </p>
        </div>
      ) : (
        <>
          <div className="flex-1 px-4 pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7E1" vertical={false} />
                <XAxis dataKey="label" tick={false} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#5A615C', dx: 4 }}
                  axisLine={false}
                  tickLine={false}
                  width={72}
                  tickFormatter={(v: number) => v.toLocaleString('es-CO')}
                />
                <Tooltip content={<BarTooltip />} cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
                <Bar dataKey="quantity" radius={[4, 4, 0, 0]}>
                  {chartData.map((_, i) => (
                    <Cell key={i} fill={BAR_COLORS[i % BAR_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="flex flex-wrap gap-x-4 gap-y-1.5 px-5 pb-3 justify-center">
            {chartData.map((entry, i) => (
              <div
                key={entry.label}
                className="flex items-center gap-1.5 text-xs text-foreground/75"
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ background: BAR_COLORS[i % BAR_COLORS.length] }}
                />
                {entry.label.charAt(0).toUpperCase() + entry.label.slice(1)}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
