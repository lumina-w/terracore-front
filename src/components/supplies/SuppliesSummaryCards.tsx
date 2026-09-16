import { useState } from 'react'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import type { Insumo } from '@/features/insumos/types'

type StockLevel = 'OK' | 'Bajo' | 'Crítico'

function getStockLevel(cantidad: number, minimo: number): StockLevel {
  const c = Number(cantidad) || 0
  const m = Number(minimo) || 0
  if (m <= 0) return c <= 0 ? 'Crítico' : 'OK'
  if (c <= m) return 'Crítico'
  if (c <= m * 1.5) return 'Bajo'
  return 'OK'
}

function Chip({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border border-black/10 bg-white/50">
      <span className="text-foreground/60 break-words">{label}</span>
      <span className="font-semibold tabular-nums text-foreground shrink-0">{value}</span>
    </span>
  )
}

function StockChip({ item, unidad }: { item: Insumo; unidad?: boolean }) {
  return (
    <span className="inline-flex items-start gap-1 text-xs px-2 py-0.5 rounded-full border border-black/10 bg-white/50">
      <span className="text-foreground/60 break-words">{item.nombre}</span>
      <span className="font-semibold tabular-nums text-foreground shrink-0">
        {item.cantidad}
        {unidad ? ` ${item.unidad}` : ''}
        {item.minimo > 0 && (
          <span className="font-normal text-foreground/50"> / {item.minimo}</span>
        )}
      </span>
    </span>
  )
}

function SummaryCard({
  headline,
  description,
  bg,
  border,
  headlineColor,
  descColor,
  dividerColor,
  open,
  children,
}: {
  headline: React.ReactNode
  description: string
  bg: string
  border: string
  headlineColor: string
  descColor: string
  dividerColor: string
  open: boolean
  children: React.ReactNode
}) {
  return (
    <div className={cn('rounded-lg border px-4 py-3.5', bg, border)}>
      <p className={cn('text-3xl font-bold leading-none tabular-nums', headlineColor)}>
        {headline}
      </p>
      <p className={cn('text-sm font-semibold mt-1', descColor)}>{description}</p>
      <div
        className={cn(
          'grid transition-[grid-template-rows] duration-200 ease-in-out',
          open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
        )}
      >
        <div className="overflow-hidden">
          <div className={cn('pt-2.5 mt-2.5 border-t flex flex-col gap-1.5', dividerColor)}>
            {children}
          </div>
        </div>
      </div>
    </div>
  )
}

function SkeletonCard({ bg, border, rowCls }: { bg: string; border: string; rowCls: string }) {
  return (
    <div
      className={cn(
        'rounded-lg border px-4 py-3.5 flex flex-col gap-2.5 animate-pulse',
        bg,
        border,
      )}
    >
      <div>
        <div className={cn('h-8 w-10 rounded mb-1.5', rowCls)} />
        <div className={cn('h-3.5 w-32 rounded', rowCls)} />
      </div>
      <div className="pt-2.5 border-t border-black/10 flex flex-col gap-1.5 items-start">
        {[1, 2, 3].map((i) => (
          <div key={i} className={cn('h-5 w-20 rounded-full', rowCls)} />
        ))}
      </div>
    </div>
  )
}

export interface SuppliesSummaryCardsProps {
  insumos: Insumo[]
  loading: boolean
}

export function SuppliesSummaryCards({ insumos, loading }: SuppliesSummaryCardsProps) {
  const [open, setOpen] = useState(true)

  const rows = insumos.map((r) => ({ ...r, _stock: getStockLevel(r.cantidad, r.minimo) }))
  const okItems = rows.filter((r) => r._stock === 'OK')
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

  return (
    <div className="flex flex-col gap-2">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors duration-[120ms] cursor-pointer"
        >
          {open ? 'Colapsar resumen' : 'Ver resumen'}
          <Icon
            name="chevron-down"
            size={13}
            className={cn('transition-transform duration-200', open && 'rotate-180')}
          />
        </button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {loading ? (
          <SkeletonCard
            bg="bg-success-100"
            border="border-success-300"
            rowCls="bg-success-300/50"
          />
        ) : (
          <SummaryCard
            headline={insumos.length}
            description="Total insumos"
            bg="bg-success-100"
            border="border-success-300"
            headlineColor="text-success-foreground"
            descColor="text-success-foreground"
            dividerColor="border-success-300"
            open={open}
          >
            {insumos.length === 0 ? (
              <span className="text-xs italic text-foreground/50">Sin insumos</span>
            ) : (
              topCats.map(([cat, cnt]) => <Chip key={cat} label={cat} value={cnt} />)
            )}
          </SummaryCard>
        )}

        {loading ? (
          <SkeletonCard bg="bg-blue-100" border="border-blue-300" rowCls="bg-blue-300/50" />
        ) : (
          <SummaryCard
            headline={okItems.length}
            description="Stock OK"
            bg="bg-blue-100"
            border="border-blue-300"
            headlineColor="text-blue-700"
            descColor="text-blue-700"
            dividerColor="border-blue-300"
            open={open}
          >
            {okItems.length === 0 ? (
              <span className="text-xs italic text-foreground/50">Sin insumos en stock OK</span>
            ) : (
              okItems.slice(0, 3).map((r) => <StockChip key={r._uuid} item={r} unidad />)
            )}
          </SummaryCard>
        )}

        {loading ? (
          <SkeletonCard
            bg="bg-warning-100"
            border="border-warning-300"
            rowCls="bg-warning-300/50"
          />
        ) : (
          <SummaryCard
            headline={bajoItems.length}
            description="Stock bajo"
            bg="bg-warning-100"
            border="border-warning-300"
            headlineColor="text-warning-foreground"
            descColor="text-warning-foreground"
            dividerColor="border-warning-300"
            open={open}
          >
            {bajoItems.length === 0 ? (
              <span className="text-xs italic text-foreground/50">Sin insumos en stock bajo</span>
            ) : (
              bajoItems.slice(0, 3).map((r) => (
                <span
                  key={r._uuid}
                  className="inline-flex items-start gap-1 text-xs px-2 py-0.5 rounded-full border border-warning-300 bg-white/50"
                >
                  <span className="text-warning-foreground break-words">{r.nombre}</span>
                  <span className="font-semibold tabular-nums text-warning-foreground shrink-0">
                    {r.cantidad}{' '}
                    <span className="font-normal opacity-60">
                      / {r.minimo} {r.unidad}
                    </span>
                  </span>
                </span>
              ))
            )}
          </SummaryCard>
        )}

        {loading ? (
          <SkeletonCard
            bg="bg-destructive-100"
            border="border-destructive-300"
            rowCls="bg-destructive-300/50"
          />
        ) : (
          <SummaryCard
            headline={critItems.length}
            description="Stock crítico"
            bg="bg-destructive-100"
            border="border-destructive-300"
            headlineColor="text-destructive-900"
            descColor="text-destructive-900"
            dividerColor="border-destructive-300"
            open={open}
          >
            {critItems.length === 0 ? (
              <span className="text-xs italic text-foreground/50">Sin insumos críticos</span>
            ) : (
              critItems.slice(0, 3).map((r) => (
                <span
                  key={r._uuid}
                  className="inline-flex items-start gap-1 text-xs px-2 py-0.5 rounded-full border border-destructive-300 bg-white/50"
                >
                  <span className="text-destructive-900 break-words">{r.nombre}</span>
                  <span className="font-semibold tabular-nums text-destructive-900 shrink-0">
                    {r.cantidad} {r.unidad}
                  </span>
                </span>
              ))
            )}
          </SummaryCard>
        )}
      </div>
    </div>
  )
}
