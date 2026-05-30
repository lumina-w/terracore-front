import { useEffect, useState } from 'react'
import { AppLayout } from '@/components/layout/AppLayout'
import { fetchWithAuth } from '@/services/auth'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'

function fmt(n: number) {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency', currency: 'COP', maximumFractionDigits: 0,
  }).format(n)
}

interface Summary {
  mes: string
  ingresos_mes: number
  ingresos_detalle: Record<string, number>
  gastos_salud_mes: number
  utilidad_estimada: number
  valor_inventario: number
  valor_herramientas: number
  valor_hato: number
}

export function FinancePage() {
  const [data, setData]       = useState<Summary | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetchWithAuth('/api/v1/finanzas/resumen/')
      .then(r => r.json())
      .then(setData)
      .finally(() => setLoading(false))
  }, [])

  if (loading) return (
    <AppLayout activeNav="finance">
      <div className="p-8 text-sm text-muted-foreground">Cargando…</div>
    </AppLayout>
  )

  const cards = [
    { label: 'Ingresos del mes',    value: data?.ingresos_mes ?? 0,    color: 'text-success-foreground', bg: 'bg-success-50',    icon: 'trending-up' },
    { label: 'Gastos salud animal', value: data?.gastos_salud_mes ?? 0, color: 'text-destructive-900',   bg: 'bg-destructive-50', icon: 'syringe' },
    { label: 'Utilidad estimada',   value: data?.utilidad_estimada ?? 0, color: (data?.utilidad_estimada ?? 0) >= 0 ? 'text-success-foreground' : 'text-destructive-900', bg: 'bg-muted', icon: 'circle-dollar-sign' },
  ]

  const patrimonials = [
    { label: 'Valor inventario insumos', value: data?.valor_inventario ?? 0 },
    { label: 'Valor herramientas',       value: data?.valor_herramientas ?? 0 },
    { label: 'Valor del hato',           value: data?.valor_hato ?? 0 },
  ]

  return (
    <AppLayout activeNav="finance">
      <div className="p-4 md:p-6 lg:p-8 space-y-6 max-w-5xl mx-auto">
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">Finanzas</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Resumen financiero estimado · {data?.mes ?? ''}
          </p>
          <p className="text-xs text-muted-foreground mt-1 italic">
            Los valores son estimados basados en precios registrados en cada módulo.
          </p>
        </div>

        {/* P&L del mes */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {cards.map(c => (
            <div key={c.label} className={cn('rounded-xl border border-border p-5', c.bg)}>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                  {c.label}
                </span>
                <div className="w-8 h-8 rounded-md bg-black/5 flex items-center justify-center">
                  <Icon name={c.icon} size={16} strokeWidth={1.75} className={c.color} />
                </div>
              </div>
              <p className={cn('text-2xl font-bold', c.color)}>{fmt(c.value)}</p>
            </div>
          ))}
        </div>

        {/* Ingresos por producto */}
        {data?.ingresos_detalle && Object.keys(data.ingresos_detalle).length > 0 && (
          <div className="bg-card border border-border rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-border">
              <h3 className="text-sm font-semibold text-foreground">Ingresos por tipo de producto</h3>
            </div>
            <div className="divide-y divide-border">
              {Object.entries(data.ingresos_detalle)
                .sort(([,a],[,b]) => b - a)
                .map(([tipo, valor]) => (
                  <div key={tipo} className="flex items-center justify-between px-5 py-3">
                    <span className="text-sm text-foreground capitalize">{tipo}</span>
                    <span className="text-sm font-semibold text-foreground tabular-nums">
                      {fmt(valor)}
                    </span>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* Patrimonio */}
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-border">
            <h3 className="text-sm font-semibold text-foreground">Patrimonio estimado</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Valor actual de activos registrados
            </p>
          </div>
          <div className="divide-y divide-border">
            {patrimonials.map(p => (
              <div key={p.label} className="flex items-center justify-between px-5 py-3">
                <span className="text-sm text-muted-foreground">{p.label}</span>
                <span className="text-sm font-semibold text-foreground tabular-nums">
                  {fmt(p.value)}
                </span>
              </div>
            ))}
            <div className="flex items-center justify-between px-5 py-3 bg-muted">
              <span className="text-sm font-bold text-foreground">Total patrimonio</span>
              <span className="text-sm font-bold text-foreground tabular-nums">
                {fmt((data?.valor_inventario ?? 0) + (data?.valor_herramientas ?? 0) + (data?.valor_hato ?? 0))}
              </span>
            </div>
          </div>
        </div>
      </div>
    </AppLayout>
  )
}
