import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Label,
  BarChart,
  Bar,
  LineChart,
  Line,
  Legend,
} from "recharts";
import { cn } from "@/lib/utils";
import { Icon } from "@/components/ui/icon";
import { AppLayout } from "@/components/layout/AppLayout";
import { getAuthHeader, fetchWithAuth } from "@/services/auth";

const BASE_URL = import.meta.env.VITE_API_URL as string;
const MONTHS_ES = [
  "Ene",
  "Feb",
  "Mar",
  "Abr",
  "May",
  "Jun",
  "Jul",
  "Ago",
  "Sep",
  "Oct",
  "Nov",
  "Dic",
];
const donutColors = [
  '#1B4332', '#D97706', '#0891B2', '#7C3AED',
  '#059669', '#B45309', '#DC2626', '#0D9488',
  '#92400E', '#1D4ED8', '#BE185D',
]
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

interface DashboardMetrics {
  animals_active: number;
  animals_this_month: number;
  supplies_low_stock: number;
  vaccines_expired: number;
  vaccines_due_soon: number;
  production_this_month: Record<string, number>;
  production_last_month: Record<string, number>;
}
interface Animal {
  id: string;
  code: string;
  name: string;
  type: string;
}
interface Supply {
  id: string;
  name: string;
  quantity: number;
  min_quantity: number;
  unit: string;
  is_low_stock: boolean;
}
interface VaccineRecord {
  id: string;
  animal: string;
  vaccine_name: string;
  expires_at: string;
  is_due_soon: boolean;
}
interface ProductionBatch {
  id: string;
  date: string;
  product_type: string;
  quantity: number;
}

function unwrapList<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === "object" && "results" in data)
    return (data as { results: T[] }).results;
  return [];
}
function sumRecord(r: Record<string, number>) {
  return Object.values(r).reduce((a, b) => a + b, 0);
}
function getLast6Months() {
  const now = new Date();
  const out = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push({
      year: d.getFullYear(),
      month: d.getMonth(),
      label: MONTHS_ES[d.getMonth()],
    });
  }
  return out;
}
const UNIT_MAP: Record<string, string> = {
  leche: 'L', huevo: 'uds', cultivo: 'kg', carne: 'kg',
  queso: 'kg', miel: 'L', lana: 'kg', frutas: 'kg',
  hortalizas: 'kg', cafe: 'kg', otro: 'uds',
}

const CHART_COLORS = [
  '#2D6A4F', '#D97706', '#0891B2', '#7C3AED',
  '#DC2626', '#059669', '#D97706', '#1D4ED8',
  '#BE185D', '#92400E', '#374151',
]

function buildLineData(batches: ProductionBatch[]) {
  const months = getLast6Months();
  const productTypes = [...new Set(batches.map(b => b.product_type))];
  const map: Record<string, Record<string, number>> = {};
  for (const b of batches) {
    const parts = b.date.split("-");
    const y = Number(parts[0]);
    const m = Number(parts[1]) - 1;
    const k = `${y}-${m}`;
    if (!map[k]) map[k] = {};
    map[k][b.product_type] = (map[k][b.product_type] ?? 0) + Number(b.quantity);
  }
  return {
    data: months.map((mo) => {
      const entry: Record<string, number | string> = { mes: mo.label };
      const monthData = map[`${mo.year}-${mo.month}`] ?? {};
      productTypes.forEach(type => { entry[type] = monthData[type] ?? 0 });
      return entry;
    }),
    productTypes,
  };
}
function buildDonutData(animals: Animal[]) {
  const counts: Record<string, number> = {};
  for (const a of animals) counts[a.type] = (counts[a.type] ?? 0) + 1;
  return Object.entries(counts).map(([name, value]) => ({ name, value }));
}
function formatDateES(iso: string) {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS_ES[d.getMonth()]}`;
}

// ── Sub-components ────────────────────────────────────────────────────────────

function SectionCard({
  title,
  action,
  children,
  className,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "bg-card rounded-lg border border-border shadow-sm flex flex-col",
        className,
      )}
    >
      <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        {action}
      </div>
      <div>{children}</div>
    </div>
  );
}

function DonutCenterLabel({
  viewBox,
  total,
}: {
  viewBox?: { cx?: number; cy?: number };
  total: number;
}) {
  const cx = viewBox?.cx ?? 0;
  const cy = viewBox?.cy ?? 0;
  return (
    <text textAnchor="middle" dominantBaseline="middle">
      <tspan x={cx} y={cy - 7} fontSize="22" fontWeight="700" fill="#0F3D2A">
        {total}
      </tspan>
      <tspan x={cx} y={cy + 12} fontSize="11" fill="#5A615C">
        animales
      </tspan>
    </text>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export function DashboardPage() {
  const navigate = useNavigate()
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [supplies, setSupplies] = useState<Supply[]>([]);
  const [vaccines, setVaccines] = useState<VaccineRecord[]>([]);
  const [batches, setBatches] = useState<ProductionBatch[]>([]);
  const [tenantName, setTenantName] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [financeData, setFinanceData] = useState<{ ingresos_mes: number } | null>(null);

  useEffect(() => {
    const h = { "Content-Type": "application/json", ...getAuthHeader() };
    Promise.all([
      fetch(`${BASE_URL}/dashboard/`, { headers: h }),
      fetch(`${BASE_URL}/animals/`, { headers: h }),
      fetch(`${BASE_URL}/inventory/supplies/`, { headers: h }),
      fetch(`${BASE_URL}/health/vaccines/`, { headers: h }),
      fetch(`${BASE_URL}/production/batches/`, { headers: h }),
      fetch(`${BASE_URL}/auth/users/me/`, { headers: h }),
    ])
      .then(async ([mR, aR, sR, vR, pR, meRes]) => {
        if (!mR.ok || !aR.ok || !sR.ok || !vR.ok || !pR.ok)
          throw new Error("fetch failed");
        const [m, a, s, v, p] = await Promise.all([
          mR.json(),
          aR.json(),
          sR.json(),
          vR.json(),
          pR.json(),
        ]);
        setMetrics(m);
        setAnimals(unwrapList(a));
        setSupplies(unwrapList(s));
        setVaccines(unwrapList(v));
        setBatches(unwrapList(p));
        if (meRes.ok) { const meData = await meRes.json(); setTenantName(meData.tenant_name ?? '') }
      })
      .catch(() => setError("Error al cargar datos."))
      .finally(() => setLoading(false));

    fetchWithAuth('/api/v1/finance/summary/')
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d) setFinanceData(d) })
      .catch(() => {});
  }, []);

  if (loading)
    return (
      <AppLayout activeNav="dashboard">
        <div className="p-8 text-sm text-muted-foreground">Cargando...</div>
      </AppLayout>
    );
  if (error)
    return (
      <AppLayout activeNav="dashboard">
        <div className="p-8 text-sm text-destructive">{error}</div>
      </AppLayout>
    );

  const prodThisTotal = metrics ? sumRecord(metrics.production_this_month) : 0;
  const prodLastTotal = metrics ? sumRecord(metrics.production_last_month) : 0;
  const prodPct =
    prodLastTotal > 0
      ? (((prodThisTotal - prodLastTotal) / prodLastTotal) * 100).toFixed(1)
      : null;
  const animalById = Object.fromEntries(animals.map((a) => [a.id, a]));

  const CARD_ROUTES: Record<string, (() => void) | null> = {
    animales:   () => navigate('/animales?exclude_dead=true'),
    produccion: () => navigate('/produccion?period=30d'),
    insumos:    () => navigate('/insumos'),
    alertas:    () => navigate('/insumos?filter=critico'),
    nuevos:     () => navigate('/animales?new_month=true'),
    ingresos:   () => navigate('/finance'),
  };

  const kpiCards = [
    {
      key: "animales",
      label: "Animales activos",
      value: String(metrics?.animals_active ?? "—"),
      sub: "en el sistema",
      icon: "beef",
      iconColor: "text-primary",
      iconBg: "bg-primary-50",
      destructive: false,
    },
    {
      key: "produccion",
      label: "Producción mensual",
      value: prodThisTotal ? prodThisTotal.toLocaleString() : "0",
      sub: prodPct
        ? `${Number(prodPct) >= 0 ? "+" : ""}${prodPct}% vs mes anterior`
        : "sin registros este mes",
      icon: "trending-up",
      iconColor: "text-success-foreground",
      iconBg: "bg-success-100",
      destructive: false,
    },
    {
      key: "insumos",
      label: "Insumos disponibles",
      value: String(supplies.length),
      sub: "ítems en stock",
      icon: "package",
      iconColor: "text-info-foreground",
      iconBg: "bg-info-100",
      destructive: false,
    },
    {
      key: "alertas",
      label: "Alertas stock crítico",
      value: String(metrics?.supplies_low_stock ?? "—"),
      sub: "requieren atención",
      icon: "alert-triangle",
      iconColor: "text-destructive-900",
      iconBg: "bg-destructive-100",
      destructive: true,
    },
    {
      key: "nuevos",
      label: "Nuevos este mes",
      value: String(metrics?.animals_this_month ?? "—"),
      sub: "animales registrados",
      icon: "plus-circle",
      iconColor: "text-accent",
      iconBg: "bg-accent-50",
      destructive: false,
    },
    {
      key: "ingresos",
      label: "Ingresos estimados",
      value: financeData
        ? new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(financeData.ingresos_mes)
        : '—',
      sub: financeData ? 'ingresos del mes actual' : 'sin datos disponibles',
      icon: "dollar-sign",
      iconColor: "text-primary",
      iconBg: "bg-primary-50",
      destructive: false,
    },
  ];

  const { data: lineData, productTypes } = buildLineData(batches);
  const donutData = buildDonutData(animals);
  const barData: { mes: string; consumo: number }[] = [];

  const vacunas = vaccines
    .filter((v) => v.is_due_soon)
    .slice(0, 6)
    .map((v) => ({
      vacuna: v.vaccine_name,
      animal: animalById[v.animal]?.code ?? v.animal,
      fecha: formatDateES(v.expires_at),
    }));

  const stockBajo = supplies
    .filter((s) => s.quantity === 0 || s.quantity <= Math.floor(s.min_quantity * 0.5))
    .slice(0, 6)
    .map((s) => ({
      nombre: s.name,
      minimo: s.min_quantity,
      actual: s.quantity,
    }));

  const actividades: {
    icon: string;
    color: string;
    bg: string;
    desc: string;
    time: string;
  }[] = [];

  return (
    <AppLayout activeNav="dashboard">
      <div className="py-8 space-y-8">
        {/* Page header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">
              Dashboard General{tenantName ? ` — ${tenantName}` : ''}
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              {new Date().toLocaleDateString('es-CO', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
            </p>
          </div>
        </div>

        {/* KPI cards — 1 col mobile, 2 tablet, 3 desktop */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {kpiCards.map((kpi) => (
            <div
              key={kpi.key}
              onClick={CARD_ROUTES[kpi.key] ?? undefined}
              className={cn(
                "bg-card rounded-lg border border-border shadow-sm px-5 py-4 min-h-[120px] flex flex-col justify-between",
                "transition-transform duration-[150ms]",
                kpi.destructive && "border-destructive-300/60",
                CARD_ROUTES[kpi.key]
                  ? "cursor-pointer hover:scale-[1.02] hover:shadow-md"
                  : "cursor-default",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-medium text-muted-foreground leading-snug">
                  {kpi.label}
                </p>
                <div
                  className={cn(
                    "w-9 h-9 rounded-md flex items-center justify-center shrink-0",
                    kpi.iconBg,
                  )}
                >
                  <Icon
                    name={kpi.icon}
                    size={18}
                    strokeWidth={1.75}
                    className={kpi.iconColor}
                  />
                </div>
              </div>
              <div>
                <p
                  className={cn(
                    "text-3xl font-bold tracking-tight",
                    kpi.destructive
                      ? "text-destructive-900"
                      : "text-foreground",
                  )}
                >
                  {kpi.value}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {kpi.sub}
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* Charts — 1 col mobile, 2 col desktop */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Area — producción últimos 6 meses (full row on desktop) */}
          <SectionCard
            title="Producción últimos 6 meses"
            className="col-span-1 lg:col-span-2"
            action={
              <button
                onClick={() => navigate('/produccion?period=6m')}
                className="text-xs font-medium text-accent hover:text-accent-hover transition-colors cursor-pointer"
              >
                Ver detalles →
              </button>
            }
          >
            {productTypes.length === 0 ? (
              <div className="py-12 text-center text-sm text-muted-foreground">
                Sin registros de producción aún.
              </div>
            ) : (
              <div className="px-4 py-4" style={{ height: 280 }}>
                <ResponsiveContainer width="100%" height={248}>
                  <LineChart
                    data={lineData}
                    margin={{ top: 4, right: 16, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E7E1" vertical={false} />
                    <XAxis
                      dataKey="mes"
                      tick={{ fontSize: 12, fill: "#5A615C" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: "#5A615C" }}
                      axisLine={false}
                      tickLine={false}
                      width={48}
                    />
                    <Tooltip
                      contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid #E5E7E1", color: "#0F3D2A" }}
                      formatter={(value, name) => [
                        `${(value as number).toLocaleString()} ${UNIT_MAP[name as string] ?? ''}`,
                        capitalize(String(name)),
                      ]}
                    />
                    <Legend
                      wrapperStyle={{ fontSize: 12, paddingTop: 8 }}
                      formatter={(value) => value.charAt(0).toUpperCase() + value.slice(1)}
                    />
                    {productTypes.map((type, i) => (
                      <Line
                        key={type}
                        type="monotone"
                        dataKey={type}
                        stroke={CHART_COLORS[i % CHART_COLORS.length]}
                        strokeWidth={2}
                        dot={{ r: 3, strokeWidth: 1 }}
                        activeDot={{ r: 5 }}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </SectionCard>

          {/* Donut — distribución de animales */}
          <SectionCard
            title="Distribución de animales"
            action={
              <button
                onClick={() => navigate('/animales')}
                className="text-xs font-medium text-accent hover:text-accent-hover transition-colors cursor-pointer"
              >
                Ver →
              </button>
            }
          >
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
                      <Cell
                        key={i}
                        fill={donutColors[i % donutColors.length]}
                      />
                    ))}
                    <Label
                      content={
                        <DonutCenterLabel
                          total={metrics?.animals_active ?? 0}
                        />
                      }
                      position="center"
                    />
                  </Pie>
                  <Tooltip
                    formatter={(value, name) => [
                      `${value} animales`,
                      capitalize(String(name)),
                    ]}
                    contentStyle={{
                      fontSize: 12,
                      borderRadius: 8,
                      border: '1px solid #E5E7E1',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="grid grid-cols-2 gap-x-2 gap-y-1 px-1 mt-2">
                {donutData.map((entry, i) => (
                  <div key={entry.name} className="flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{
                        backgroundColor: donutColors[i % donutColors.length],
                      }}
                    />
                    <span className="text-xs text-muted-foreground truncate">
                      {capitalize(entry.name)}
                    </span>
                    <span className="text-xs font-semibold text-foreground ml-auto tabular-nums">
                      {entry.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </SectionCard>

          {/* Bar — lotes con consumo de insumos */}
          <SectionCard title="Lotes con consumo de insumos">
            <div className="px-4 py-4" style={{ height: 260 }}>
              <ResponsiveContainer width="100%" height={228}>
                <BarChart
                  data={barData}
                  margin={{ top: 4, right: 8, left: 0, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="#E5E7E1"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="mes"
                    tick={{ fontSize: 12, fill: "#5A615C" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: "#5A615C" }}
                    axisLine={false}
                    tickLine={false}
                    width={40}
                  />
                  <Tooltip
                    contentStyle={{
                      fontSize: 12,
                      borderRadius: 8,
                      border: "1px solid #E5E7E1",
                      color: "#0F3D2A",
                    }}
                    formatter={(v) => [`${v as number} unidades`, "Consumo"]}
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
            action={
              <button
                onClick={() => navigate('/salud-animal')}
                className="text-xs font-medium text-accent hover:text-accent-hover transition-colors cursor-pointer"
              >
                Ver →
              </button>
            }
          >
            <ul className="divide-y divide-border">
              {vacunas.map((v, i) => (
                <li
                  key={i}
                  className="flex items-center justify-between gap-2 px-5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">
                      {v.vacuna}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">
                      {v.animal}
                    </p>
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
            action={
              <button
                onClick={() => navigate('/insumos?filter=stock_bajo')}
                className="text-xs font-medium text-accent hover:text-accent-hover transition-colors cursor-pointer"
              >
                Ver →
              </button>
            }
          >
            <ul className="divide-y divide-border">
              {stockBajo.map((s, i) => (
                <li
                  key={i}
                  className="flex items-center justify-between gap-2 px-5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">
                      {s.nombre}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Mín: {s.minimo}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 inline-flex items-center px-2 py-0.5 rounded-xs text-xs font-semibold tabular-nums",
                      s.actual <= s.minimo * 0.6
                        ? "bg-destructive-100 text-destructive-900"
                        : "bg-warning-100 text-warning-foreground",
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
                  <div
                    className={cn(
                      "w-7 h-7 rounded-md flex items-center justify-center shrink-0 mt-0.5",
                      a.bg,
                    )}
                  >
                    <Icon
                      name={a.icon}
                      size={13}
                      strokeWidth={2}
                      className={a.color}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-foreground leading-snug">
                      {a.desc}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {a.time}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </SectionCard>
        </div>
      </div>
    </AppLayout>
  );
}
