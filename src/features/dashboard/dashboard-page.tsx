import React from 'react'
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Label,
  BarChart, Bar,
} from 'recharts'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { AppLayout } from '@/components/layout/AppLayout'

// ── Static data ───────────────────────────────────────────────────────────────

const kpiCards = [
  {
    key: 'animales',
    label: 'Animales activos',
    value: '342',
    sub: 'en el sistema',
    icon: 'beef',
    iconColor: 'text-primary',
    iconBg: 'bg-primary-50',
    destructive: false,
  },
  {
    key: 'produccion',
    label: 'Producción mensual',
    value: '12,408 L',
    sub: '+8% vs mes anterior',
    icon: 'trending-up',
    iconColor: 'text-success-foreground',
    iconBg: 'bg-success-100',
    destructive: false,
  },
  {
    key: 'insumos',
    label: 'Insumos disponibles',
    value: '48',
    sub: 'ítems en stock',
    icon: 'package',
    iconColor: 'text-info-foreground',
    iconBg: 'bg-info-100',
    destructive: false,
  },
  {
    key: 'alertas',
    label: 'Alertas stock bajo',
    value: '6',
    sub: 'requieren atención',
    icon: 'alert-triangle',
    iconColor: 'text-destructive-900',
    iconBg: 'bg-destructive-100',
    destructive: true,
  },
  {
    key: 'nuevos',
    label: 'Nuevos este mes',
    value: '14',
    sub: 'animales registrados',
    icon: 'plus-circle',
    iconColor: 'text-accent',
    iconBg: 'bg-accent-50',
    destructive: false,
  },
  {
    key: 'ingresos',
    label: 'Ingresos estimados',
    value: '$8.4M',
    sub: 'COP este mes',
    icon: 'dollar-sign',
    iconColor: 'text-primary',
    iconBg: 'bg-primary-50',
    destructive: false,
  },
]

const areaData = [
  { mes: 'Nov', produccion: 9800 },
  { mes: 'Dic', produccion: 10500 },
  { mes: 'Ene', produccion: 9200 },
  { mes: 'Feb', produccion: 11300 },
  { mes: 'Mar', produccion: 10800 },
  { mes: 'Abr', produccion: 12408 },
]

const donutData = [
  { name: 'Bovino',  value: 142 },
  { name: 'Porcino', value: 86  },
  { name: 'Ovino',   value: 54  },
  { name: 'Equino',  value: 38  },
  { name: 'Aves',    value: 22  },
]
const donutColors = ['#1B4332', '#3A7556', '#5C9A78', '#D97706', '#8FBDA3']

const barData = [
  { mes: 'Nov', consumo: 320 },
  { mes: 'Dic', consumo: 410 },
  { mes: 'Ene', consumo: 290 },
  { mes: 'Feb', consumo: 380 },
  { mes: 'Mar', consumo: 450 },
  { mes: 'Abr', consumo: 390 },
]

const vacunas = [
  { vacuna: 'Aftosa',       animal: 'Bovino #BOV-221', fecha: '10 may' },
  { vacuna: 'Brucelosis',   animal: 'Bovino #BOV-089', fecha: '12 may' },
  { vacuna: 'Leptospira',   animal: 'Bovino #BOV-145', fecha: '15 may' },
  { vacuna: 'IBR/DVB',      animal: 'Lote Vacas A',    fecha: '18 may' },
  { vacuna: 'Rabia',        animal: 'Bovino #BOV-302', fecha: '20 may' },
  { vacuna: 'Clostridiosis',animal: 'Lote Porcinos',   fecha: '22 may' },
]

const stockBajo = [
  { nombre: 'Ivermectina 1%',    minimo: 20,  actual: 12  },
  { nombre: 'Antibiótico Pen-G', minimo: 15,  actual: 8   },
  { nombre: 'Vitamina ADE',      minimo: 50,  actual: 45  },
  { nombre: 'Sal mineralizada',  minimo: 400, actual: 380 },
  { nombre: 'Agujas 18G',        minimo: 100, actual: 78  },
  { nombre: 'Guantes estériles', minimo: 200, actual: 165 },
]

const actividades = [
  { icon: 'plus-circle',   color: 'text-success-foreground', bg: 'bg-success-100',  desc: 'Animal #BOV-349 registrado',             time: 'Hace 10 min' },
  { icon: 'alert-triangle',color: 'text-warning-foreground', bg: 'bg-warning-100',  desc: 'Stock bajo: Ivermectina 1%',              time: 'Hace 25 min' },
  { icon: 'stethoscope',   color: 'text-info-foreground',    bg: 'bg-info-100',     desc: 'Vacuna aplicada — Lote Vacas A',          time: 'Hace 1 h'    },
  { icon: 'package',       color: 'text-accent',             bg: 'bg-accent-50',    desc: 'Insumo recibido: Concentrado 500 kg',     time: 'Hace 2 h'    },
  { icon: 'trending-up',   color: 'text-primary',            bg: 'bg-primary-50',   desc: 'Producción registrada: 1,240 L',          time: 'Hace 3 h'    },
  { icon: 'user-check',    color: 'text-success-foreground', bg: 'bg-success-100',  desc: 'Valentina actualizó perfil de animal',    time: 'Hace 4 h'    },
]

// ── Sub-components ────────────────────────────────────────────────────────────

function SectionCard({
  title,
  action,
  children,
  className,
}: {
  title: string
  action?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('bg-card rounded-lg border border-border shadow-sm flex flex-col', className)}>
      <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        {action}
      </div>
      <div className="flex-1 min-h-0">{children}</div>
    </div>
  )
}

function DonutCenterLabel({ viewBox }: { viewBox?: { cx?: number; cy?: number } }) {
  const cx = viewBox?.cx ?? 0
  const cy = viewBox?.cy ?? 0
  return (
    <text textAnchor="middle" dominantBaseline="middle">
      <tspan x={cx} y={cy - 7} fontSize="22" fontWeight="700" fill="#0F3D2A">342</tspan>
      <tspan x={cx} y={cy + 12} fontSize="11" fill="#5A615C">animales</tspan>
    </text>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export function DashboardPage() {
  return (
    <AppLayout activeNav="dashboard">
      <div className="py-8 space-y-8">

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

        {/* KPI cards — 1 col mobile, 2 tablet, 3 desktop */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {kpiCards.map((kpi) => (
            <div
              key={kpi.key}
              className={cn(
                'bg-card rounded-lg border border-border shadow-sm px-5 py-4 min-h-[120px] flex flex-col justify-between',
                kpi.destructive && 'border-destructive-300/60',
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-medium text-muted-foreground leading-snug">{kpi.label}</p>
                <div className={cn('w-9 h-9 rounded-md flex items-center justify-center shrink-0', kpi.iconBg)}>
                  <Icon name={kpi.icon} size={18} strokeWidth={1.75} className={kpi.iconColor} />
                </div>
              </div>
              <div>
                <p className={cn('text-3xl font-bold tracking-tight', kpi.destructive ? 'text-destructive-900' : 'text-foreground')}>
                  {kpi.value}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">{kpi.sub}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Charts — 1 col mobile, 2 col desktop */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

          {/* Area — producción últimos 6 meses (full row on desktop) */}
          <SectionCard title="Producción últimos 6 meses" className="col-span-1 lg:col-span-2">
            <div className="px-4 py-4" style={{ height: 280 }}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={areaData} margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="areaGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%"  stopColor="#1B4332" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#1B4332" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7E1" vertical={false} />
                  <XAxis dataKey="mes" tick={{ fontSize: 12, fill: '#5A615C' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#5A615C' }} axisLine={false} tickLine={false} width={48} />
                  <Tooltip
                    contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #E5E7E1', color: '#0F3D2A' }}
                    formatter={(v: number) => [`${v.toLocaleString()} L`, 'Producción']}
                  />
                  <Area
                    type="monotone"
                    dataKey="produccion"
                    stroke="#1B4332"
                    strokeWidth={2}
                    fill="url(#areaGradient)"
                    dot={{ r: 3, fill: '#1B4332', strokeWidth: 0 }}
                    activeDot={{ r: 5 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>

          {/* Donut — distribución de animales */}
          <SectionCard title="Distribución de animales">
            <div className="px-4 py-2" style={{ height: 260 }}>
              <ResponsiveContainer width="100%" height={160}>
                <PieChart>
                  <Pie
                    data={donutData}
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={72}
                    dataKey="value"
                    paddingAngle={2}
                  >
                    {donutData.map((_entry, i) => (
                      <Cell key={i} fill={donutColors[i % donutColors.length]} />
                    ))}
                    <Label content={<DonutCenterLabel />} position="center" />
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 px-2 mt-1">
                {donutData.map((entry, i) => (
                  <div key={entry.name} className="flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: donutColors[i % donutColors.length] }}
                    />
                    <span className="text-xs text-muted-foreground truncate">{entry.name}</span>
                    <span className="text-xs font-semibold text-foreground ml-auto tabular-nums">{entry.value}</span>
                  </div>
                ))}
              </div>
            </div>
          </SectionCard>

          {/* Bar — lotes con consumo de insumos */}
          <SectionCard title="Lotes con consumo de insumos">
            <div className="px-4 py-4" style={{ height: 260 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7E1" vertical={false} />
                  <XAxis dataKey="mes" tick={{ fontSize: 12, fill: '#5A615C' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#5A615C' }} axisLine={false} tickLine={false} width={40} />
                  <Tooltip
                    contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #E5E7E1', color: '#0F3D2A' }}
                    formatter={(v: number) => [`${v} unidades`, 'Consumo']}
                  />
                  <Bar dataKey="consumo" fill="#D97706" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>
        </div>

        {/* Widgets — 1 col mobile, 3 col desktop */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 pb-8">

          {/* Próximas vacunas */}
          <SectionCard
            title="Próximas vacunas"
            action={<a href="#" className="text-xs font-medium text-accent hover:text-accent-hover transition-colors">Ver →</a>}
          >
            <ul className="divide-y divide-border">
              {vacunas.map((v, i) => (
                <li key={i} className="flex items-center justify-between gap-2 px-5 py-2.5">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">{v.vacuna}</p>
                    <p className="text-xs text-muted-foreground truncate">{v.animal}</p>
                  </div>
                  <span className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-xs text-xs font-medium bg-info-100 text-info-foreground">
                    {v.fecha}
                  </span>
                </li>
              ))}
            </ul>
          </SectionCard>

          {/* Stock bajo */}
          <SectionCard
            title="Stock bajo"
            action={<a href="#" className="text-xs font-medium text-accent hover:text-accent-hover transition-colors">Ver →</a>}
          >
            <ul className="divide-y divide-border">
              {stockBajo.map((s, i) => (
                <li key={i} className="flex items-center justify-between gap-2 px-5 py-2.5">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">{s.nombre}</p>
                    <p className="text-xs text-muted-foreground">Mín: {s.minimo}</p>
                  </div>
                  <span
                    className={cn(
                      'shrink-0 inline-flex items-center px-2 py-0.5 rounded-xs text-xs font-semibold tabular-nums',
                      s.actual <= s.minimo * 0.6
                        ? 'bg-destructive-100 text-destructive-900'
                        : 'bg-warning-100 text-warning-foreground',
                    )}
                  >
                    {s.actual}
                  </span>
                </li>
              ))}
            </ul>
          </SectionCard>

          {/* Actividad reciente */}
          <SectionCard title="Actividad reciente">
            <ul className="divide-y divide-border">
              {actividades.map((a, i) => (
                <li key={i} className="flex items-start gap-3 px-5 py-2.5">
                  <div className={cn('w-7 h-7 rounded-md flex items-center justify-center shrink-0 mt-0.5', a.bg)}>
                    <Icon name={a.icon} size={13} strokeWidth={2} className={a.color} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-foreground leading-snug">{a.desc}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{a.time}</p>
                  </div>
                </li>
              ))}
            </ul>
          </SectionCard>
        </div>

      </div>
    </AppLayout>
  )
}
