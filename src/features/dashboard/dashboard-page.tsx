import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { AppLayout } from '@/components/layout/AppLayout'

// ── Types ─────────────────────────────────────────────────────────────────────

type StatusVariant = 'success' | 'warning' | 'destructive' | 'info' | 'muted'
type AlertSeverity = 'critical' | 'warning' | 'info'

// ── Static mock data ──────────────────────────────────────────────────────────

const kpis = [
  {
    key: 'animales',
    label: 'Total Animales',
    value: '1,248',
    unit: 'cabezas',
    delta: '+24 este mes',
    positive: true,
    icon: 'beef',
    iconBg: 'bg-primary-50',
    iconColor: 'text-primary',
  },
  {
    key: 'ingresos',
    label: 'Ingresos del Mes',
    value: '$184,320',
    unit: '',
    delta: '+8.3% vs anterior',
    positive: true,
    icon: 'trending-up',
    iconBg: 'bg-success-100',
    iconColor: 'text-success-foreground',
  },
  {
    key: 'produccion',
    label: 'Producción Leche',
    value: '4,830',
    unit: 'L hoy',
    delta: '−120 L vs ayer',
    positive: false,
    icon: 'droplets',
    iconBg: 'bg-info-100',
    iconColor: 'text-info-foreground',
  },
  {
    key: 'alertas',
    label: 'Alertas Activas',
    value: '3',
    unit: '',
    delta: '1 crítica sin atender',
    positive: false,
    icon: 'alert-circle',
    iconBg: 'bg-destructive-100',
    iconColor: 'text-destructive-900',
  },
]

const productions = [
  { id: 'PRD-1041', tipo: 'Leche',  lote: 'Lote Vacas A',    cantidad: '1,240 L', fecha: 'Hoy 06:30',  status: 'Procesado'  as const },
  { id: 'PRD-1040', tipo: 'Leche',  lote: 'Lote Vacas B',    cantidad: '980 L',   fecha: 'Hoy 06:30',  status: 'Procesado'  as const },
  { id: 'PRD-1039', tipo: 'Huevos', lote: 'Galpón 3',        cantidad: '840 un',  fecha: 'Ayer 07:00', status: 'Despachado' as const },
  { id: 'PRD-1038', tipo: 'Leche',  lote: 'Lote Vacas A',    cantidad: '1,180 L', fecha: 'Ayer 06:30', status: 'En bodega'  as const },
  { id: 'PRD-1037', tipo: 'Carne',  lote: 'Lote Porcinos B', cantidad: '420 kg',  fecha: '04 may',     status: 'Despachado' as const },
]

type ProductionStatus = 'Procesado' | 'Despachado' | 'En bodega' | 'Pendiente'

const productionStatusMap: Record<ProductionStatus, StatusVariant> = {
  Procesado:  'success',
  Despachado: 'info',
  'En bodega': 'muted',
  Pendiente:  'warning',
}

const healthAlerts: { severity: AlertSeverity; title: string; body: string }[] = [
  {
    severity: 'critical',
    title: 'Fiebre alta detectada',
    body: 'Vaca #BOV-221 — 41.2 °C — Galpón 2',
  },
  {
    severity: 'warning',
    title: 'Vacuna vencimiento próximo',
    body: '8 bovinos pendientes — Aftosa — Vence 10 may',
  },
  {
    severity: 'warning',
    title: 'Stock bajo: Ivermectina 1%',
    body: '12 frascos disponibles — Mínimo recomendado: 20',
  },
  {
    severity: 'info',
    title: 'Revisión veterinaria programada',
    body: 'Lote Vacas B — Mañana 9 may a las 08:00',
  },
]

const insumos = [
  { nombre: 'Concentrado Bovino', stock: '2,400', unidad: 'kg',      status: 'ok'      as const },
  { nombre: 'Ivermectina 1%',     stock: '12',    unidad: 'frascos', status: 'warning' as const },
  { nombre: 'Vitamina ADE',       stock: '45',    unidad: 'frascos', status: 'ok'      as const },
  { nombre: 'Sal mineralizada',   stock: '380',   unidad: 'kg',      status: 'ok'      as const },
  { nombre: 'Antibiótico Pen-G',  stock: '8',     unidad: 'viales',  status: 'critical'as const },
]

type InsumoStatus = 'ok' | 'warning' | 'critical'

const livestock = [
  { tipo: 'Bovinos',  cantidad: '642', label: '51%', barClass: 'w-[51%]' },
  { tipo: 'Porcinos', cantidad: '318', label: '25%', barClass: 'w-[25%]' },
  { tipo: 'Aves',     cantidad: '220', label: '18%', barClass: 'w-[18%]' },
  { tipo: 'Caprinos', cantidad: '68',  label: '6%',  barClass: 'w-[6%]'  },
]

// ── Sub-components ────────────────────────────────────────────────────────────

const statusVariantClasses: Record<StatusVariant, string> = {
  success:     'bg-success-100 text-success-foreground',
  warning:     'bg-warning-100 text-warning-foreground',
  destructive: 'bg-destructive-100 text-destructive-900',
  info:        'bg-info-100 text-info-foreground',
  muted:       'bg-muted text-muted-foreground',
}

function Badge({ label, variant }: { label: string; variant: StatusVariant }) {
  return (
    <span
      className={cn(
        'inline-flex items-center px-2 py-0.5 rounded-xs text-xs font-medium',
        statusVariantClasses[variant],
      )}
    >
      {label}
    </span>
  )
}

const alertConfig: Record<AlertSeverity, { iconName: string; color: string; bgColor: string }> = {
  critical: { iconName: 'alert-circle',   color: 'text-destructive-900', bgColor: 'bg-destructive-100' },
  warning:  { iconName: 'alert-triangle', color: 'text-warning-foreground', bgColor: 'bg-warning-100' },
  info:     { iconName: 'info',           color: 'text-info-foreground',    bgColor: 'bg-info-100' },
}

function AlertItem({
  severity,
  title,
  body,
}: {
  severity: AlertSeverity
  title: string
  body: string
}) {
  const cfg = alertConfig[severity]
  return (
    <div className="flex gap-3 py-3 border-b border-border last:border-0">
      <div className={cn('w-8 h-8 rounded-md flex items-center justify-center shrink-0', cfg.bgColor)}>
        <Icon name={cfg.iconName} size={15} strokeWidth={2} className={cfg.color} />
      </div>
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground leading-snug">{title}</p>
        <p className="text-xs text-muted-foreground leading-snug mt-0.5">{body}</p>
      </div>
    </div>
  )
}

const insumoStatusMap: Record<InsumoStatus, { variant: StatusVariant; label: string }> = {
  ok:       { variant: 'success',     label: 'OK'      },
  warning:  { variant: 'warning',     label: 'Bajo'    },
  critical: { variant: 'destructive', label: 'Crítico' },
}

// ── Section card wrapper ──────────────────────────────────────────────────────

function Card({
  title,
  children,
  className,
  action,
}: {
  title: string
  children: React.ReactNode
  className?: string
  action?: React.ReactNode
}) {
  return (
    <div className={cn('bg-card rounded-lg shadow-sm border border-border flex flex-col', className)}>
      <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        {action}
      </div>
      <div className="flex-1 min-h-0">{children}</div>
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export function DashboardMainPage() {
  return (
    <AppLayout activeNav="dashboard">
      <div className="px-8 py-6 space-y-6 max-w-[1280px]">

        {/* Page header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Dashboard</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Bienvenida, Valentina · Martes 6 de mayo de 2026
            </p>
          </div>
          <button
            type="button"
            className="inline-flex items-center gap-2 h-9 px-4 rounded-md bg-primary text-white text-sm font-medium hover:bg-primary-hover transition-colors duration-[120ms] shrink-0 cursor-pointer"
          >
            <Icon name="plus" size={15} strokeWidth={2.25} />
            Nueva orden
          </button>
        </div>

        {/* KPI grid */}
        <div className="grid grid-cols-4 gap-4">
          {kpis.map((kpi) => (
            <div
              key={kpi.key}
              className="bg-card rounded-lg shadow-sm border border-border px-5 py-4"
            >
              <div className="flex items-start justify-between gap-2 mb-3">
                <p className="text-xs font-medium text-muted-foreground leading-snug">{kpi.label}</p>
                <div className={cn('w-8 h-8 rounded-md flex items-center justify-center shrink-0', kpi.iconBg)}>
                  <Icon name={kpi.icon} size={16} strokeWidth={1.75} className={kpi.iconColor} />
                </div>
              </div>
              <p className="text-2xl font-bold text-foreground tracking-tight">
                {kpi.value}
                {kpi.unit && (
                  <span className="text-sm font-normal text-muted-foreground ml-1">{kpi.unit}</span>
                )}
              </p>
              <div className="flex items-center gap-1 mt-1.5">
                <Icon
                  name={kpi.positive ? 'trending-up' : 'trending-down'}
                  size={13}
                  strokeWidth={2}
                  className={kpi.positive ? 'text-success-foreground' : 'text-destructive-900'}
                />
                <p
                  className={cn(
                    'text-xs font-medium',
                    kpi.positive ? 'text-success-foreground' : 'text-destructive-900',
                  )}
                >
                  {kpi.delta}
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* Main content row */}
        <div className="grid grid-cols-5 gap-4">

          {/* Productions table */}
          <Card
            title="Últimas Producciones"
            className="col-span-3"
            action={
              <a href="#" className="text-xs font-medium text-accent hover:text-accent-hover transition-colors">
                Ver todo
              </a>
            }
          >
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="px-5 py-2.5 text-left text-xs font-medium text-muted-foreground">ID</th>
                  <th className="px-5 py-2.5 text-left text-xs font-medium text-muted-foreground">Tipo</th>
                  <th className="px-5 py-2.5 text-left text-xs font-medium text-muted-foreground">Lote</th>
                  <th className="px-5 py-2.5 text-right text-xs font-medium text-muted-foreground">Cantidad</th>
                  <th className="px-5 py-2.5 text-left text-xs font-medium text-muted-foreground">Fecha</th>
                  <th className="px-5 py-2.5 text-left text-xs font-medium text-muted-foreground">Estado</th>
                </tr>
              </thead>
              <tbody>
                {productions.map((row) => (
                  <tr key={row.id} className="border-b border-border last:border-0 hover:bg-muted/50 transition-colors duration-[120ms]">
                    <td className="px-5 py-3 font-mono text-xs text-muted-foreground">{row.id}</td>
                    <td className="px-5 py-3 text-sm text-foreground">{row.tipo}</td>
                    <td className="px-5 py-3 text-sm text-foreground">{row.lote}</td>
                    <td className="px-5 py-3 text-sm text-foreground text-right font-medium">{row.cantidad}</td>
                    <td className="px-5 py-3 text-xs text-muted-foreground">{row.fecha}</td>
                    <td className="px-5 py-3">
                      <Badge label={row.status} variant={productionStatusMap[row.status]} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {/* Health alerts */}
          <Card title="Alertas de Salud" className="col-span-2">
            <div className="px-5">
              {healthAlerts.map((alert, i) => (
                <AlertItem key={i} severity={alert.severity} title={alert.title} body={alert.body} />
              ))}
            </div>
          </Card>
        </div>

        {/* Bottom row */}
        <div className="grid grid-cols-5 gap-4 pb-6">

          {/* Insumos */}
          <Card title="Estado de Insumos" className="col-span-3">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="px-5 py-2.5 text-left text-xs font-medium text-muted-foreground">Insumo</th>
                  <th className="px-5 py-2.5 text-right text-xs font-medium text-muted-foreground">Stock</th>
                  <th className="px-5 py-2.5 text-left text-xs font-medium text-muted-foreground">Unidad</th>
                  <th className="px-5 py-2.5 text-left text-xs font-medium text-muted-foreground">Estado</th>
                </tr>
              </thead>
              <tbody>
                {insumos.map((row) => (
                  <tr key={row.nombre} className="border-b border-border last:border-0 hover:bg-muted/50 transition-colors duration-[120ms]">
                    <td className="px-5 py-3 text-sm text-foreground">{row.nombre}</td>
                    <td className="px-5 py-3 text-sm font-medium text-foreground text-right">{row.stock}</td>
                    <td className="px-5 py-3 text-xs text-muted-foreground">{row.unidad}</td>
                    <td className="px-5 py-3">
                      <Badge
                        label={insumoStatusMap[row.status].label}
                        variant={insumoStatusMap[row.status].variant}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {/* Livestock distribution */}
          <Card title="Distribución del Ganado" className="col-span-2">
            <div className="px-5 py-2 space-y-3">
              {livestock.map((item) => (
                <div key={item.tipo}>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-sm text-foreground">{item.tipo}</span>
                    <span className="text-sm font-semibold text-foreground tabular-nums">
                      {item.cantidad}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                    <div className={cn('h-full rounded-full bg-primary', item.barClass)} />
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">{item.label} del total</p>
                </div>
              ))}
            </div>
          </Card>
        </div>

      </div>
    </AppLayout>
  )
}
