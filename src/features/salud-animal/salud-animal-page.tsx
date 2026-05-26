import React, { useState, useMemo, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { Pagination } from "@/components/shared/Pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { VacunaRecord, AnimalSimple } from "@/features/salud-animal/types";
import type { Usuario } from "@/features/usuarios/types";
import { useSaludAnimal } from "@/hooks/useSaludAnimal";
import { useRole } from "@/hooks/useRole";
import { useTrialGuard } from "@/hooks/useTrialGuard";
import { TrialBlockModal } from "@/components/shared/TrialBlockModal";

// ── Helpers (auth) ────────────────────────────────────────────────────────
function getCurrentUserUuid(): string {
  try {
    const t = localStorage.getItem('tc_access') ?? sessionStorage.getItem('tc_access')
    if (!t) return ''
    return JSON.parse(atob(t.split('.')[1])).user_id ?? ''
  } catch { return '' }
}

// ── Types ──────────────────────────────────────────────────────────────────
type Resultado = "exitoso" | "reacción" | "pendiente";
type Tab = "alertas" | "historial" | "por-animal";

type ModalState =
  | { kind: "new" }
  | { kind: "edit"; row: VacunaRecord }
  | { kind: "delete"; row: VacunaRecord };

// ── Constants ─────────────────────────────────────────────────────────────
const TODAY_ISO = new Date().toISOString().slice(0, 10);
const TODAY = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00");
const DUE_SOON_DAYS = 14;

const VACUNAS = [
  "Aftosa + Brucella",
  "Antiparasitario",
  "Antiparasitario ivermectina",
  "Antibiótico Penicilina",
  "Triple Bovina",
  "Reproductiva",
  "Oxitetraciclina",
  "Encefalitis equina",
  "Tétanos equino",
  "Vitamina ADE",
  "Parvovirus porcino",
  "Desparasitación porcina",
  "Mixta ovina",
  "Cólera porcina",
];

const RESULTADOS: Resultado[] = ["exitoso", "reacción", "pendiente"];
const UNIDADES = ["ml", "cc", "ui", "g"];
const ESPECIES = ["Bovino", "Porcino", "Ovino", "Equino", "Caprino"];
const ESTADOS_SALUD = [
  "Saludable",
  "Enfermo",
  "En cuarentena",
  "En tratamiento",
  "Vacunación pendiente",
  "Recién nacido",
];

// ── Helpers ───────────────────────────────────────────────────────────────
function parseISO(s: string): Date | null {
  if (!s || s === "—") return null;
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function fmtDate(iso: string): string {
  if (!iso || iso === "—") return "—";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function fmtShort(iso: string): string {
  const dt = parseISO(iso);
  if (!dt) return "—";
  const meses = [
    "ene",
    "feb",
    "mar",
    "abr",
    "may",
    "jun",
    "jul",
    "ago",
    "sep",
    "oct",
    "nov",
    "dic",
  ];
  return `${dt.getDate()} ${meses[dt.getMonth()]}`;
}

function daysBetween(iso: string): number | null {
  const dt = parseISO(iso);
  if (!dt) return null;
  return Math.round((dt.getTime() - TODAY.getTime()) / 86_400_000);
}

type RelDays =
  | { kind: "overdue"; text: string; days: number }
  | { kind: "today"; text: string; days: 0 }
  | { kind: "tomorrow"; text: string; days: 1 }
  | { kind: "future"; text: string; days: number };

function relDays(iso: string): RelDays | null {
  const d = daysBetween(iso);
  if (d === null) return null;
  if (d < 0)
    return {
      kind: "overdue",
      text: `Venció hace ${-d} día${-d === 1 ? "" : "s"}`,
      days: d,
    };
  if (d === 0) return { kind: "today", text: "Hoy", days: 0 };
  if (d === 1) return { kind: "tomorrow", text: "Mañana", days: 1 };
  return { kind: "future", text: `En ${d} días`, days: d };
}

function animalById(id: string, animals: AnimalSimple[]): AnimalSimple {
  return (
    animals.find((a) => a._uuid === id) ?? {
      _uuid: id,
      id: "—",
      nombre: "—",
      especie: "—",
      estado: "—",
    }
  );
}

function nextId(records: VacunaRecord[]): string {
  const nums = records
    .map((r) => parseInt(r.id.replace("VAC-", ""), 10))
    .filter((n) => !isNaN(n));
  const next = nums.length > 0 ? Math.max(...nums) + 1 : 1;
  return `VAC-${String(next).padStart(3, "0")}`;
}

// ── SelectNative ──────────────────────────────────────────────────────────
function SelectNative({
  value,
  onChange,
  options,
  className,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  options: Array<{ label: string; value: string }>;
  className?: string;
  placeholder?: string;
}) {
  return (
    <div className="relative">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          "appearance-none w-full pl-3 pr-8 border border-border rounded-lg text-sm text-foreground bg-card cursor-pointer",
          "focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring",
          "transition-[border-color,box-shadow] duration-[120ms]",
          className,
        )}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
        <Icon name="chevron-down" size={14} />
      </span>
    </div>
  );
}

// ── ResultadoBadge ────────────────────────────────────────────────────────
function ResultadoBadge({ value }: { value: Resultado }) {
  return (
    <span
      className={cn(
        "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap",
        value === "exitoso" &&
          "bg-success-100 text-success-foreground border-success-300",
        value === "reacción" &&
          "bg-warning-100 text-warning-foreground border-warning-300",
        value === "pendiente" &&
          "bg-info-100 text-info-foreground border-info-300",
      )}
    >
      {value === "exitoso"
        ? "Exitoso"
        : value === "reacción"
          ? "Reacción"
          : "Pendiente"}
    </span>
  );
}

// ── AlertStrip ────────────────────────────────────────────────────────────
function AlertStrip({ historial }: { historial: VacunaRecord[] }) {
  const expired = historial.filter((r) => {
    const d = daysBetween(r.proxima);
    return d !== null && d < 0;
  });
  const dueSoon = historial.filter((r) => {
    const d = daysBetween(r.proxima);
    return d !== null && d >= 0 && d <= DUE_SOON_DAYS;
  });
  if (expired.length === 0 && dueSoon.length === 0) return null;
  return (
    <div className="flex flex-col sm:flex-row gap-3">
      {expired.length > 0 && (
        <div className="flex items-center gap-2.5 flex-1 min-w-[200px] px-4 py-3 rounded-md bg-destructive-100 border border-destructive-300 text-destructive-900">
          <Icon
            name="triangle-alert"
            size={16}
            className="text-destructive-700 shrink-0"
          />
          <span className="text-sm font-semibold">
            {expired.length} vacuna{expired.length !== 1 ? "s" : ""} vencida
            {expired.length !== 1 ? "s" : ""}
          </span>
          <span className="text-xs text-destructive-700 hidden sm:inline">
            · Requieren atención inmediata
          </span>
        </div>
      )}
      {dueSoon.length > 0 && (
        <div className="flex items-center gap-2.5 flex-1 min-w-[200px] px-4 py-3 rounded-md bg-warning-100 border border-warning-300 text-warning-foreground">
          <Icon name="clock" size={16} className="text-warning-700 shrink-0" />
          <span className="text-sm font-semibold">
            {dueSoon.length} próxima{dueSoon.length !== 1 ? "s" : ""} a vencer
          </span>
          <span className="text-xs text-warning-700 hidden sm:inline">
            · En los próximos {DUE_SOON_DAYS} días
          </span>
        </div>
      )}
    </div>
  );
}

// ── AlertasTab ────────────────────────────────────────────────────────────
type AlertRow = VacunaRecord & { rel: RelDays };

function VacunaAlertCard({
  row,
  kind,
  animals,
}: {
  row: AlertRow;
  kind: "overdue" | "upcoming";
  animals: AnimalSimple[];
}) {
  const a = animalById(row.animalId, animals);
  if (kind === "overdue") {
    return (
      <div className={cn(
        'rounded-lg border p-4 flex items-start gap-3',
        'bg-destructive-100 border-destructive-300',
      )}>
        <div className="w-10 h-10 rounded-md flex items-center justify-center shrink-0 bg-destructive-200 text-destructive-900">
          <Icon name="syringe" size={20} />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-foreground leading-snug">
            {row.vacuna}
          </p>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-1">
            <span className="font-medium text-foreground">{a.nombre}</span>
            <span>·</span>
            <span className="font-mono">{a.id}</span>
          </div>
          <div className="text-xs font-semibold text-destructive-700 mt-1.5">
            {row.rel.text}
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="rounded-lg border p-4 flex flex-col gap-2.5 bg-card border-border shadow-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="w-8 h-8 rounded-md flex items-center justify-center shrink-0 bg-primary-100 text-primary">
          <Icon name="syringe" size={15} />
        </div>
        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-primary-100 text-primary shrink-0">
          {fmtShort(row.proxima)}
        </span>
      </div>
      <p className="text-sm font-semibold text-foreground leading-snug">
        {row.vacuna}
      </p>
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">{a.nombre}</span>
        <span>·</span>
        <span className="font-mono">{a.id}</span>
      </div>
      <div className={cn(
        "text-xs font-semibold",
        row.rel.kind === "today" || row.rel.kind === "tomorrow"
          ? "text-warning-700"
          : "text-muted-foreground",
      )}>
        {row.rel.text}
      </div>
    </div>
  );
}

function AlertasTab({
  historial,
  animals,
}: {
  historial: VacunaRecord[];
  animals: AnimalSimple[];
}) {
  const overdue: AlertRow[] = [];
  const upcoming: AlertRow[] = [];
  historial.forEach((r) => {
    const rel = relDays(r.proxima);
    if (!rel) return;
    if (rel.kind === "overdue") overdue.push({ ...r, rel });
    else if (rel.days <= 30) upcoming.push({ ...r, rel });
  });
  overdue.sort((a, b) => a.rel.days - b.rel.days);
  upcoming.sort((a, b) => a.rel.days - b.rel.days);

  if (overdue.length === 0 && upcoming.length === 0) {
    return (
      <div className="text-center py-16 text-muted-foreground">
        <p className="text-base font-semibold mb-1">Sin alertas activas</p>
        <p className="text-sm">
          No hay vacunas vencidas ni próximas en los próximos 30 días.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {overdue.length > 0 && (
        <section>
          <div className="flex items-center gap-2 mb-3">
            <Icon
              name="triangle-alert"
              size={15}
              className="text-destructive-700"
            />
            <h3 className="text-sm font-semibold text-foreground">
              Vacunas vencidas ({overdue.length})
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {overdue.map((r) => (
              <VacunaAlertCard key={r._uuid} row={r} kind="overdue" animals={animals} />
            ))}
          </div>
        </section>
      )}
      {upcoming.length > 0 && (
        <section>
          <div className="flex items-center gap-2 mb-3">
            <Icon name="calendar" size={15} className="text-muted-foreground" />
            <h3 className="text-sm font-semibold text-foreground">
              Próximas vacunaciones — 30 días ({upcoming.length})
            </h3>
          </div>
          <div className="relative">
            <div className="absolute left-[19px] top-0 bottom-0 w-px bg-border" />
            <div className="flex flex-col">
              {upcoming.map((r, i) => {
                const a = animalById(r.animalId, animals);
                const rel = relDays(r.proxima);
                const isLast = i === upcoming.length - 1;
                return (
                  <div key={r._uuid} className={cn("flex items-start gap-4", !isLast && "pb-4")}>
                    <div className="relative z-10 flex-shrink-0 w-[38px] flex justify-center pt-[3px]">
                      <div className={cn(
                        "w-[14px] h-[14px] rounded-full border-2 bg-orange-50",
                        rel?.kind === "today" || rel?.kind === "tomorrow"
                          ? "border-orange-500"
                          : "border-orange-400",
                      )} />
                    </div>
                    <div className="flex-1 min-w-0 flex items-start justify-between gap-4 py-0.5">
                      <div className="min-w-0">
                        <span className="inline-block text-[11px] font-semibold text-muted-foreground mb-1">
                          {fmtShort(r.proxima)}
                        </span>
                        <p className="text-sm font-semibold text-foreground leading-snug">
                          {r.vacuna}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {a.nombre} · <span className="font-mono">{a.id}</span> · {a.especie}
                        </p>
                      </div>
                      {rel && (
                        <span className={cn(
                          "text-xs font-medium whitespace-nowrap shrink-0 pt-[3px]",
                          rel.kind === "today" || rel.kind === "tomorrow"
                            ? "text-warning-700 font-semibold"
                            : "text-muted-foreground",
                        )}>
                          {rel.text}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

// ── HistorialTab ──────────────────────────────────────────────────────────
function HistorialTab({
  historial,
  animals,
  onEdit,
  onDelete,
  canWrite,
  canDelete,
}: {
  historial: VacunaRecord[];
  animals: AnimalSimple[];
  onEdit: (row: VacunaRecord) => void;
  onDelete: (row: VacunaRecord) => void;
  canWrite?: boolean;
  canDelete?: boolean;
}) {
  const [q, setQ] = useState("");
  const [resFilter, setRes] = useState("");
  const [anmFilter, setAnm] = useState("");
  const [costoMin, setCostoMin] = useState('');
  const [costoMax, setCostoMax] = useState('');
  const [pageHistorial, setPageHistorial] = useState(1);
  const [pageSizeHistorial, setPageSizeHistorial] = useState(25);
  const [sortKey, setSortKey] = useState("aplicada");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const hasActions = canWrite || canDelete

  useEffect(() => { setPageHistorial(1) }, [q, resFilter, anmFilter, costoMin, costoMax])

  function onSort(col: string) {
    if (sortKey === col) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(col);
      setSortDir(col === "aplicada" || col === "proxima" ? "desc" : "asc");
    }
  }

  const filtered = useMemo(() => {
    let rows = historial;
    if (q) {
      const t = q.toLowerCase();
      rows = rows.filter((r) => {
        const a = animalById(r.animalId, animals);
        return (
          r.vacuna.toLowerCase().includes(t) ||
          a.nombre.toLowerCase().includes(t) ||
          a.id.toLowerCase().includes(t) ||
          r.veterinario.toLowerCase().includes(t)
        );
      });
    }
    if (resFilter) rows = rows.filter((r) => r.resultado === resFilter);
    if (anmFilter) {
      const t = anmFilter.toLowerCase();
      rows = rows.filter((r) => {
        const a = animalById(r.animalId, animals);
        return (
          a.nombre.toLowerCase().includes(t) || a.id.toLowerCase().includes(t)
        );
      });
    }
    if (costoMin !== '') rows = rows.filter(r => (r.treatment_cost ?? 0) >= Number(costoMin));
    if (costoMax !== '') rows = rows.filter(r => (r.treatment_cost ?? 0) <= Number(costoMax));
    return [...rows].sort((a, b) => {
      let av: string | number, bv: string | number;
      if (sortKey === "animal") {
        av = animalById(a.animalId, animals).nombre;
        bv = animalById(b.animalId, animals).nombre;
      } else if (sortKey === "dosis" || sortKey === "treatment_cost") {
        av = Number((a as Record<string, unknown>)[sortKey] ?? 0);
        bv = Number((b as Record<string, unknown>)[sortKey] ?? 0);
      } else {
        av = ((a as Record<string, unknown>)[sortKey] as string) ?? "";
        bv = ((b as Record<string, unknown>)[sortKey] as string) ?? "";
      }
      if (av < bv) return sortDir === "asc" ? -1 : 1;
      if (av > bv) return sortDir === "asc" ? 1 : -1;
      return 0;
    });
  }, [historial, animals, q, resFilter, anmFilter, sortKey, sortDir, costoMin, costoMax]);

  const paginatedHistorial = filtered.slice((pageHistorial - 1) * pageSizeHistorial, pageHistorial * pageSizeHistorial)

  const SortIcons = ({ col }: { col: string }) => (
    <span className="inline-flex flex-col text-[9px] leading-none ml-1 align-middle">
      <span
        className={
          sortKey === col && sortDir === "asc" ? "opacity-100" : "opacity-30"
        }
      >
        ▲
      </span>
      <span
        className={
          sortKey === col && sortDir === "desc" ? "opacity-100" : "opacity-30"
        }
      >
        ▼
      </span>
    </span>
  );

  const thCls = cn(
    "bg-muted border-b border-border text-left px-4 py-3.5 text-xs font-semibold text-muted-foreground",
    "whitespace-nowrap cursor-pointer select-none",
    "transition-colors duration-[120ms] hover:text-foreground",
  );
  const hasFilter = !!(q || resFilter || anmFilter || costoMin !== '' || costoMax !== '');

  return (
    <div className="flex flex-col gap-4 h-full">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 shrink-0">
        <Input
          iconLeft={<Icon name="search" size={16} />}
          placeholder="Buscar por animal, vacuna o veterinario…"
          value={q}
          onChange={(e) => setQ((e.target as HTMLInputElement).value)}
        />
        <SelectNative
          value={resFilter}
          onChange={setRes}
          className="h-9"
          placeholder="Todos los resultados"
          options={RESULTADOS.map((r) => ({
            value: r,
            label: r.charAt(0).toUpperCase() + r.slice(1),
          }))}
        />
        <div className="relative">
          <input
            value={anmFilter}
            onChange={(e) => setAnm(e.target.value)}
            placeholder="Filtrar por animal…"
            className={cn(
              "w-full h-9 pl-3 pr-3 border border-border rounded-lg text-sm text-foreground bg-card",
              "focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring",
              "transition-[border-color,box-shadow] duration-[120ms] placeholder:text-muted-foreground",
            )}
          />
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <span className="text-xs text-muted-foreground whitespace-nowrap">Costo tratam.:</span>
        <input
          type="number" min="0" placeholder="Mín"
          value={costoMin}
          onChange={e => { setCostoMin(e.target.value); setPageHistorial(1) }}
          className="w-24 h-9 px-2 border border-border rounded-lg text-sm focus:outline-none focus:border-primary bg-card"
        />
        <span className="text-xs text-muted-foreground">—</span>
        <input
          type="number" min="0" placeholder="Máx"
          value={costoMax}
          onChange={e => { setCostoMax(e.target.value); setPageHistorial(1) }}
          className="w-24 h-9 px-2 border border-border rounded-lg text-sm focus:outline-none focus:border-primary bg-card"
        />
      </div>

      {/* Mobile card list — hidden on lg+ */}
      <div className="lg:hidden space-y-3">
        {filtered.length === 0 ? (
          <div className="py-16 px-5 text-center text-sm text-muted-foreground">
            <p className="text-base font-semibold mb-1">Sin resultados</p>
            <p>No hay registros que coincidan con los filtros actuales.</p>
            {hasFilter && (
              <Button
                variant="ghost"
                size="sm"
                className="mt-3"
                onClick={() => {
                  setQ("");
                  setRes("");
                  setAnm("");
                  setCostoMin(''); setCostoMax('');
                }}
              >
                Limpiar filtros
              </Button>
            )}
          </div>
        ) : (
          paginatedHistorial.map((r) => {
            const a = animalById(r.animalId, animals);
            const rel = relDays(r.proxima);
            return (
              <div
                key={r._uuid}
                className="bg-card border border-border rounded-lg p-4 shadow-xs space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-foreground">{a.nombre}</p>
                    <p className="text-xs text-muted-foreground font-mono mt-0.5">
                      {a.id}
                    </p>
                  </div>
                  <ResultadoBadge value={r.resultado} />
                </div>
                <p className="text-sm font-medium text-foreground">
                  {r.vacuna}
                </p>
                <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
                  <div>
                    <span className="text-muted-foreground">Aplicada: </span>
                    <span className="font-medium">{fmtDate(r.aplicada)}</span>
                  </div>
                  <span className="font-mono bg-muted px-2 py-0.5 rounded border border-border">
                    {r.dosis} {r.unidad}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-border">
                  <div className="text-xs space-y-0.5">
                    <p className="text-muted-foreground">{r.veterinario}</p>
                    <p
                      className={cn(
                        "font-medium",
                        rel?.kind === "overdue"
                          ? "text-destructive-700 font-semibold"
                          : rel?.kind === "today" || rel?.kind === "tomorrow"
                            ? "text-warning-700 font-semibold"
                            : "",
                      )}
                    >
                      Próxima: {fmtDate(r.proxima)}
                    </p>
                  </div>
                  {hasActions && <div className="flex gap-1">
                    {canWrite && (
                    <button
                      title="Editar"
                      onClick={() => onEdit(r)}
                      className="w-[30px] h-[30px] rounded-md inline-flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-[120ms] cursor-pointer"
                    >
                      <Icon name="pencil" size={15} />
                    </button>
                    )}
                    {canDelete && (
                    <button
                      title="Eliminar"
                      onClick={() => onDelete(r)}
                      className="w-[30px] h-[30px] rounded-md inline-flex items-center justify-center text-destructive hover:bg-destructive-100 hover:text-destructive-900 transition-colors duration-[120ms] cursor-pointer"
                    >
                      <Icon name="trash-2" size={15} />
                    </button>
                    )}
                  </div>}
                </div>
              </div>
            );
          })
        )}
        <Pagination
          total={filtered.length}
          pageSize={pageSizeHistorial}
          page={pageHistorial}
          onPage={setPageHistorial}
          onPageSize={setPageSizeHistorial}
        />
      </div>

      {/* Desktop table — hidden below lg */}
      <div className="hidden lg:flex lg:flex-col flex-1 min-h-0 bg-card border border-border rounded-lg shadow-xs overflow-hidden">
        <div className="overflow-auto flex-1 min-h-0">
          <table className="w-full border-collapse text-sm">
            <thead className="sticky top-0 z-[35]">
              <tr>
                <th className={thCls} onClick={() => onSort("animal")}>
                  Animal
                  <SortIcons col="animal" />
                </th>
                <th className={thCls} onClick={() => onSort("vacuna")}>
                  Vacuna
                  <SortIcons col="vacuna" />
                </th>
                <th className={thCls} onClick={() => onSort("aplicada")}>
                  Aplicada
                  <SortIcons col="aplicada" />
                </th>
                <th
                  className={cn(thCls, "text-right")}
                  onClick={() => onSort("dosis")}
                >
                  Dosis
                  <SortIcons col="dosis" />
                </th>
                <th className={thCls} onClick={() => onSort("veterinario")}>
                  Veterinario
                  <SortIcons col="veterinario" />
                </th>
                <th className={thCls} onClick={() => onSort("proxima")}>
                  Próxima
                  <SortIcons col="proxima" />
                </th>
                <th className={thCls} onClick={() => onSort("resultado")}>
                  Resultado
                  <SortIcons col="resultado" />
                </th>
                <th
                  className={cn(thCls, "text-right hidden lg:table-cell")}
                  onClick={() => onSort("treatment_cost")}
                >
                  Costo
                  <SortIcons col="treatment_cost" />
                </th>
                {hasActions && <th className="bg-muted border-b border-border text-right px-4 py-3.5 text-xs font-semibold text-muted-foreground whitespace-nowrap">
                  Acciones
                </th>}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8}>
                    <div className="py-16 px-5 text-center text-sm text-muted-foreground">
                      <p className="text-base font-semibold mb-1">
                        Sin resultados
                      </p>
                      <p>
                        No hay registros que coincidan con los filtros actuales.
                      </p>
                      {hasFilter && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="mt-3"
                          onClick={() => {
                            setQ("");
                            setRes("");
                            setAnm("");
                          }}
                        >
                          Limpiar filtros
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              )}
              {paginatedHistorial.map((r) => {
                const a = animalById(r.animalId, animals);
                const rel = relDays(r.proxima);
                return (
                  <tr
                    key={r._uuid}
                    className="border-b border-border last:border-0 hover:bg-muted/50 transition-colors duration-[120ms]"
                  >
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-foreground">
                        {a.nombre}
                      </p>
                      <p className="text-xs text-muted-foreground font-mono mt-0.5">
                        {a.id}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-sm">{r.vacuna}</td>
                    <td className="px-4 py-3.5 text-sm whitespace-nowrap">
                      {fmtDate(r.aplicada)}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <span className="text-xs font-mono bg-muted px-2 py-0.5 rounded border border-border whitespace-nowrap">
                        {r.dosis} {r.unidad}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-sm">{r.veterinario}</td>
                    <td className="px-4 py-3.5 text-sm whitespace-nowrap">
                      <span
                        className={cn(
                          rel?.kind === "overdue"
                            ? "text-destructive-700 font-semibold"
                            : rel?.kind === "today" || rel?.kind === "tomorrow"
                              ? "text-warning-700 font-semibold"
                              : "",
                        )}
                      >
                        {fmtDate(r.proxima)}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <ResultadoBadge value={r.resultado} />
                    </td>
                    <td className="hidden lg:table-cell px-4 py-3.5 text-sm text-right tabular-nums text-muted-foreground whitespace-nowrap">
                      {fmtCOP(r.treatment_cost)}
                    </td>
                    {hasActions && <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      {canWrite && (
                      <button
                        title="Editar"
                        onClick={() => onEdit(r)}
                        className="w-[30px] h-[30px] rounded-md inline-flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-[120ms] cursor-pointer"
                      >
                        <Icon name="pencil" size={15} />
                      </button>
                      )}
                      {canDelete && (
                      <button
                        title="Eliminar"
                        onClick={() => onDelete(r)}
                        className="w-[30px] h-[30px] rounded-md inline-flex items-center justify-center text-destructive hover:bg-destructive-100 hover:text-destructive-900 transition-colors duration-[120ms] cursor-pointer"
                      >
                        <Icon name="trash-2" size={15} />
                      </button>
                      )}
                    </td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination
          total={filtered.length}
          pageSize={pageSizeHistorial}
          page={pageHistorial}
          onPage={setPageHistorial}
          onPageSize={setPageSizeHistorial}
        />
      </div>
    </div>
  );
}

// ── PorAnimalTab ──────────────────────────────────────────────────────────
function buildAnimalSummary(animal: AnimalSimple, historial: VacunaRecord[]) {
  const own = historial.filter((h) => h.animalId === animal._uuid);
  const sorted = [...own].sort((a, b) => (a.aplicada < b.aplicada ? 1 : -1));
  const ultima = sorted[0]?.aplicada || null;
  const next = own
    .map((h) => ({ p: h.proxima, d: parseISO(h.proxima) }))
    .filter((x) => x.d && x.d >= TODAY)
    .sort((a, b) => a.d!.getTime() - b.d!.getTime());
  return { total: own.length, ultima, proxima: next[0]?.p || null };
}

function AnimalStateBadge({ estado }: { estado: string }) {
  const styles: Record<string, string> = {
    Saludable: "bg-success-100 text-success-foreground border-success-300",
    Enfermo: "bg-destructive-100 text-destructive-900 border-destructive-300",
    "En cuarentena":
      "bg-warning-100 text-warning-foreground border-warning-300",
    "En tratamiento": "bg-info-100 text-info-foreground border-info-300",
    "Vacunación pendiente": "bg-muted text-muted-foreground border-border",
    "Recién nacido": "bg-primary-100 text-primary border-primary-200",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap",
        styles[estado] ?? "bg-muted text-muted-foreground border-border",
      )}
    >
      {estado}
    </span>
  );
}

function AnimalVaccineCard({
  animal,
  summary,
}: {
  animal: AnimalSimple;
  summary: ReturnType<typeof buildAnimalSummary>;
}) {
  const proxRel = summary.proxima ? relDays(summary.proxima) : null;
  const isOverdue = proxRel?.kind === "overdue";
  const isSoon = proxRel && !isOverdue && proxRel.days <= 7;

  return (
    <div
      className={cn(
        "bg-card border rounded-lg p-4 shadow-xs flex flex-col gap-3",
        isOverdue
          ? "border-destructive-300"
          : isSoon
            ? "border-warning-300"
            : "border-border",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground leading-tight truncate">
            {animal.nombre}
          </p>
          <p className="text-xs text-muted-foreground font-mono mt-0.5 truncate">
            {animal.id} · {animal.especie}
          </p>
        </div>
        <AnimalStateBadge estado={animal.estado} />
      </div>
      <div className="space-y-1.5 text-xs border-t border-border pt-3">
        <div className="flex justify-between">
          <span className="text-muted-foreground">Total vacunas</span>
          <span className="font-semibold text-foreground">{summary.total}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Última aplicada</span>
          <span className="font-medium">{fmtDate(summary.ultima || "")}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-muted-foreground">Próxima</span>
          <span
            className={cn(
              "font-medium text-right",
              isOverdue && "text-destructive-700 font-semibold",
              isSoon && "text-warning-700 font-semibold",
            )}
          >
            {fmtDate(summary.proxima || "")}
            {proxRel && (
              <span className="block text-[10px] opacity-70 font-normal">
                {proxRel.text}
              </span>
            )}
          </span>
        </div>
      </div>
    </div>
  );
}

function PorAnimalTab({
  historial,
  animals,
}: {
  historial: VacunaRecord[];
  animals: AnimalSimple[];
}) {
  const [q, setQ] = useState("");
  const [especie, setEsp] = useState("");
  const [estado, setEst] = useState("");
  const [pageAnimales, setPageAnimales] = useState(1);
  const [pageSizeAnimales, setPageSizeAnimales] = useState(25);

  useEffect(() => { setPageAnimales(1) }, [q, especie, estado])

  const filtered = useMemo(
    () =>
      animals.filter((a) => {
        if (especie && a.especie !== especie) return false;
        if (estado && a.estado !== estado) return false;
        if (q) {
          const t = q.toLowerCase();
          if (
            !a.nombre.toLowerCase().includes(t) &&
            !a.id.toLowerCase().includes(t)
          )
            return false;
        }
        return true;
      }).sort((a, b) => a.nombre.localeCompare(b.nombre)),
    [animals, q, especie, estado],
  );

  const paginatedAnimales = filtered.slice((pageAnimales - 1) * pageSizeAnimales, pageAnimales * pageSizeAnimales)

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-[1fr_200px_240px_auto] items-center gap-3.5">
        <Input
          iconLeft={<Icon name="search" size={16} />}
          placeholder="Buscar por nombre o código…"
          value={q}
          onChange={(e) => setQ((e.target as HTMLInputElement).value)}
        />
        <SelectNative
          value={especie}
          onChange={setEsp}
          className="h-9"
          placeholder="Todas las especies"
          options={ESPECIES.map((e) => ({ value: e, label: e }))}
        />
        <SelectNative
          value={estado}
          onChange={setEst}
          className="h-9"
          placeholder="Todos los estados"
          options={ESTADOS_SALUD.map((e) => ({ value: e, label: e }))}
        />
        <span className="text-xs text-muted-foreground whitespace-nowrap">
          {filtered.length} {filtered.length === 1 ? "animal" : "animales"}
        </span>
      </div>
      {filtered.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <p className="text-base font-semibold mb-1">Sin resultados</p>
          <p className="text-sm">Ajusta los filtros para ver más animales.</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {paginatedAnimales.map((a) => (
              <AnimalVaccineCard
                key={a._uuid}
                animal={a}
                summary={buildAnimalSummary(a, historial)}
              />
            ))}
          </div>
          <Pagination
            total={filtered.length}
            pageSize={pageSizeAnimales}
            page={pageAnimales}
            onPage={setPageAnimales}
            onPageSize={setPageSizeAnimales}
          />
        </>
      )}
    </div>
  );
}

// ── VacunaForm ────────────────────────────────────────────────────────────
type VacunaDraft = {
  _uuid: string;
  id: string;
  animalId: string;
  vacuna: string;
  aplicada: string;
  dosis: string;
  unidad: string;
  veterinario: string;
  proxima: string;
  resultado: Resultado;
  treatment_cost: string;
};

function VacunaForm({
  initial,
  records,
  animals,
  vets,
  onCancel,
  onSave,
  isAdmin,
  currentUserId,
}: {
  initial?: VacunaRecord;
  records: VacunaRecord[];
  animals: AnimalSimple[];
  vets: Usuario[];
  onCancel: () => void;
  onSave: (r: VacunaRecord) => void;
  isAdmin: boolean;
  currentUserId: string;
}) {
  const [d, setD] = useState<VacunaDraft>(() =>
    initial
      ? { ...initial, dosis: String(initial.dosis), treatment_cost: String(initial.treatment_cost ?? '') }
      : {
          _uuid: '',
          id: nextId(records),
          animalId: animals[0]?._uuid ?? "",
          vacuna: VACUNAS[0],
          aplicada: TODAY_ISO,
          dosis: "5",
          unidad: "ml",
          veterinario: isAdmin ? '' : currentUserId,
          proxima: "",
          resultado: "pendiente",
          treatment_cost: "",
        },
  );
  const initialRef = useRef(d)
  const isDirty = JSON.stringify(d) !== JSON.stringify(initialRef.current)

  const set = (k: keyof VacunaDraft, v: string) =>
    setD((p) => ({ ...p, [k]: v }));
  const valid =
    d.animalId &&
    d.vacuna.trim() &&
    d.aplicada &&
    Number(d.dosis) > 0 &&
    d.veterinario;

  const fldCls = cn(
    "w-full h-[38px] px-3 border border-border rounded-md text-sm text-foreground bg-card",
    "transition-[border-color,box-shadow] duration-[120ms]",
    "focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring",
  );
  const lblCls = "text-xs font-semibold text-muted-foreground";
  const row = (lbl: string, children: React.ReactNode) => (
    <div className="flex flex-col gap-1.5">
      <label className={lblCls}>{lbl}</label>
      {children}
    </div>
  );
  return (
    <>
      <div className="px-4 py-4 md:px-6 md:py-5 border-b border-border shrink-0">
        <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">
          {initial ? "Editar vacunación" : "Registrar vacuna"}
        </h2>
        <p className="text-sm text-muted-foreground">
          {initial
            ? "Actualiza los detalles del registro."
            : "Registra una vacunación aplicada al animal."}
        </p>
      </div>
      <div className="px-4 py-4 md:px-6 md:py-5 overflow-y-auto flex-1">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-3.5">
          {row(
            "Animal",
            <div className="relative">
              <select
                value={d.animalId}
                onChange={(e) => set("animalId", e.target.value)}
                className={cn(fldCls, "appearance-none pr-8 cursor-pointer")}
              >
                {animals.map((a) => (
                  <option key={a._uuid} value={a._uuid}>
                    {a.nombre} — {a.id} · {a.especie}
                  </option>
                ))}
              </select>
              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
                <Icon name="chevron-down" size={14} />
              </span>
            </div>,
          )}
          {row(
            "Vacuna",
            <>
              <input
                className={fldCls}
                list="vac-list"
                value={d.vacuna}
                onChange={(e) => set("vacuna", e.target.value)}
                placeholder="Ej. Aftosa + Brucella"
              />
              <datalist id="vac-list">
                {VACUNAS.map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </>,
          )}
          {row(
            "Fecha aplicada",
            <input
              className={fldCls}
              type="date"
              max={TODAY_ISO}
              value={d.aplicada}
              onChange={(e) => set("aplicada", e.target.value)}
            />,
          )}
          {row(
            "Próxima dosis",
            <input
              className={fldCls}
              type="date"
              value={d.proxima}
              onChange={(e) => set("proxima", e.target.value)}
            />,
          )}
          {row(
            "Dosis",
            <div className="flex gap-2">
              <input
                className={fldCls}
                type="number"
                min="0"
                step="0.5"
                value={d.dosis}
                onChange={(e) => set("dosis", e.target.value)}
                style={{ flex: 1 }}
              />
              <div className="relative w-24 shrink-0">
                <select
                  value={d.unidad}
                  onChange={(e) => set("unidad", e.target.value)}
                  className={cn(
                    fldCls,
                    "appearance-none pr-8 cursor-pointer w-24",
                  )}
                >
                  {UNIDADES.map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </select>
                <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
                  <Icon name="chevron-down" size={14} />
                </span>
              </div>
            </div>,
          )}
          {row("Veterinario", isAdmin ? (
            <div className="relative">
              <select value={d.veterinario}
                onChange={e => set('veterinario', e.target.value)}
                className={cn(fldCls, 'appearance-none pr-8 cursor-pointer')}>
                <option value="">— Seleccionar —</option>
                {vets.map(v => (
                  <option key={v._uuid} value={v._uuid}>{v.nombre}</option>
                ))}
              </select>
              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
                <Icon name="chevron-down" size={14} />
              </span>
            </div>
          ) : (
            <input
              className={cn(fldCls, 'bg-muted text-muted-foreground cursor-not-allowed opacity-60')}
              type="text"
              value={vets.find(v => v._uuid === d.veterinario)?.nombre || ''}
              disabled
              readOnly
            />
          ))}
          {row(
            "Resultado",
            <div className="relative">
              <select
                value={d.resultado}
                onChange={(e) => set("resultado", e.target.value as Resultado)}
                className={cn(fldCls, "appearance-none pr-8 cursor-pointer")}
              >
                {RESULTADOS.map((r) => (
                  <option key={r} value={r}>
                    {r.charAt(0).toUpperCase() + r.slice(1)}
                  </option>
                ))}
              </select>
              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
                <Icon name="chevron-down" size={14} />
              </span>
            </div>,
          )}
          {row(
            "Costo del tratamiento (COP)",
            <input
              className={fldCls}
              type="number"
              min="0"
              step="1000"
              placeholder="Ej. 35000"
              value={d.treatment_cost}
              onChange={(e) => set("treatment_cost", e.target.value)}
            />,
          )}
        </div>
      </div>
      <div className="flex justify-end gap-2.5 px-4 py-3 md:px-6 md:py-3.5 border-t border-border bg-muted shrink-0">
        <Button variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button
          variant="primary"
          disabled={!valid || (!!initial && !isDirty)}
          onClick={() =>
            valid &&
            onSave({
              ...d,
              dosis: Number(d.dosis),
              proxima: d.proxima || "—",
              treatment_cost: d.treatment_cost === '' ? null : Number(d.treatment_cost),
            })
          }
        >
          {initial ? "Guardar cambios" : "Registrar"}
        </Button>
      </div>
    </>
  );
}

// ── SaludContent ──────────────────────────────────────────────────────────
const fmtCOP = (v?: number | null) =>
  v != null ? `$${Number(v).toLocaleString('es-CO')}` : '—';

function SaludContent() {
  const { isAdmin, canWrite, canDelete } = useRole();
  const currentUserId = getCurrentUserUuid();
  const { isBlocked } = useTrialGuard();
  const [blockModal, setBlockModal] = useState(false);
  const guard = (action: () => void) => { if (isBlocked) { setBlockModal(true); return } action() }
  const {
    vacunas: data,
    animales,
    vets,
    loading,
    error: fetchError,
    create,
    update,
    remove,
  } = useSaludAnimal();

  const [tab, setTab] = useState<Tab>("alertas");
  const [modal, setModal] = useState<ModalState | null>(null);
  const [toast, setToast] = useState<{
    text: string;
    kind: "ok" | "error";
  } | null>(null);

  if (loading)
    return (
      <div className="p-6 text-sm text-muted-foreground">
        Cargando salud animal…
      </div>
    );
  if (fetchError)
    return (
      <div className="p-6 text-sm text-destructive">
        Error al cargar: {fetchError}
      </div>
    );

  function showToast(text: string, kind: "ok" | "error" = "ok") {
    setToast({ text, kind });
    setTimeout(() => setToast(null), 3000);
  }

  const expiredCount = data.filter((r) => {
    const d = daysBetween(r.proxima);
    return d !== null && d < 0;
  }).length;
  const soonCount = data.filter((r) => {
    const d = daysBetween(r.proxima);
    return d !== null && d >= 0 && d <= DUE_SOON_DAYS;
  }).length;
  const alertBadge = expiredCount + soonCount;

  const tabCls = (t: Tab) =>
    cn(
      "flex items-center gap-2 px-3 py-2 md:px-4 md:py-2.5 text-sm font-medium border-b-2 whitespace-nowrap",
      "transition-[color,border-color] duration-[120ms] cursor-pointer",
      tab === t
        ? "border-primary text-primary"
        : "border-transparent text-muted-foreground hover:text-foreground hover:border-border",
    );

  return (
    <div className="p-4 md:p-8 space-y-6">
      {/* Page header */}
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">
            Salud Animal
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Gestiona vacunaciones y seguimiento sanitario por animal.
          </p>
        </div>
        {canWrite && (
        <Button
          variant="primary"
          size="md"
          className="w-full md:w-auto"
          iconLeft={<Icon name="plus" size={15} />}
          onClick={() => guard(() => setModal({ kind: "new" }))}
        >
          Registrar vacuna
        </Button>
        )}
      </div>

      {/* Alert strip */}
      <AlertStrip historial={data} />

      {/* ── Sticky tabs + content ─────────────────────────────────────────── */}
      <div className="sticky top-0 z-20 bg-background -mx-4 md:-mx-8 px-4 md:px-8 pb-4 md:pb-8 flex flex-col h-[calc(100svh-3.5rem)] overflow-hidden">
        <div className="flex border-b border-border mb-6 overflow-x-auto shrink-0">
          <button
            className={tabCls("alertas")}
            onClick={() => setTab("alertas")}
          >
            <Icon name="triangle-alert" size={15} />
            Alertas
            {alertBadge > 0 && (
              <span className="ml-1 px-1.5 py-px rounded-full text-[10px] font-bold bg-destructive-700 text-primary-900 leading-none">
                {alertBadge}
              </span>
            )}
          </button>
          <button
            className={tabCls("historial")}
            onClick={() => setTab("historial")}
          >
            <Icon name="list" size={15} />
            Historial
          </button>
          <button
            className={tabCls("por-animal")}
            onClick={() => setTab("por-animal")}
          >
            <Icon name="layout-grid" size={15} />
            Por animal
          </button>
        </div>

        <div key={tab} className="animate-tc-fade-up flex-1 min-h-0 overflow-hidden">
          {tab === "alertas" && (
            <div className="h-full overflow-y-auto">
              <AlertasTab historial={data} animals={animales} />
            </div>
          )}
          {tab === "historial" && (
            <HistorialTab
              historial={data}
              animals={animales}
              onEdit={(r) => guard(() => setModal({ kind: "edit", row: r }))}
              onDelete={(r) => guard(() => setModal({ kind: "delete", row: r }))}
              canWrite={canWrite}
              canDelete={canDelete}
            />
          )}
          {tab === "por-animal" && (
            <div className="h-full overflow-y-auto">
              <PorAnimalTab historial={data} animals={animales} />
            </div>
          )}
        </div>
      </div>{/* end sticky section */}

      {/* Modals */}
      {modal && createPortal(
        <div
          className="fixed inset-0 z-50 flex items-center justify-center md:p-6 bg-primary-900/40"
          onClick={() => setModal(null)}
        >
          <div
            className="bg-card md:rounded-xl shadow-xl w-full md:max-w-[560px] h-full md:h-auto md:max-h-[calc(100vh-48px)] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {(modal.kind === "new" || modal.kind === "edit") && (
              <VacunaForm
                initial={modal.kind === "edit" ? modal.row : undefined}
                records={data}
                animals={animales}
                vets={vets}
                isAdmin={isAdmin}
                currentUserId={currentUserId}
                onCancel={() => setModal(null)}
                onSave={async (r) => {
                  if (modal.kind === "new") {
                    try {
                      await create(r);
                      setModal(null);
                      showToast(
                        `Vacunación de ${animalById(r.animalId, animales).nombre} registrada`,
                      );
                    } catch (e) {
                      showToast(
                        e instanceof Error ? e.message : String(e),
                        "error",
                      );
                    }
                  } else {
                    try {
                      await update(r);
                      setModal(null);
                      showToast("Registro actualizado");
                    } catch (e) {
                      showToast(
                        e instanceof Error ? e.message : String(e),
                        "error",
                      );
                    }
                  }
                }}
              />
            )}
            {modal.kind === "delete" && (
              <>
                <div className="px-4 py-4 md:px-6 md:py-5 border-b border-border shrink-0">
                  <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">
                    ¿Eliminar este registro?
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    Esta acción no se puede deshacer.
                  </p>
                </div>
                <div className="px-4 py-4 md:px-6 md:py-5 flex-1">
                  <div className="p-4 bg-muted rounded-md border border-border">
                    <p className="text-sm font-semibold">{modal.row.vacuna}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {animalById(modal.row.animalId, animales).nombre} ·{" "}
                      {modal.row.animalId} · aplicada{" "}
                      {fmtDate(modal.row.aplicada)}
                    </p>
                  </div>
                </div>
                <div className="flex justify-end gap-2.5 px-4 py-3 md:px-6 md:py-3.5 border-t border-border bg-muted shrink-0">
                  <Button variant="secondary" onClick={() => setModal(null)}>
                    Cancelar
                  </Button>
                  <Button
                    variant="danger"
                    iconLeft={<Icon name="trash-2" size={15} />}
                    onClick={async () => {
                      try {
                        await remove(modal.row._uuid);
                        setModal(null);
                        showToast("Registro eliminado");
                      } catch (e) {
                        showToast(
                          e instanceof Error ? e.message : String(e),
                          "error",
                        );
                      }
                    }}
                  >
                    Eliminar
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
      , document.body)}

      {blockModal && <TrialBlockModal onClose={() => setBlockModal(false)} />}

      {/* Toast */}
      {toast && (
        <div className="fixed right-6 top-6 z-[200] pointer-events-none">
          <div
            className={cn(
              "flex items-center gap-2.5 px-4 py-3 rounded-md shadow-lg text-sm text-white",
              toast.kind === "error" ? "bg-destructive-900" : "bg-primary-800",
            )}
          >
            <Icon
              name={toast.kind === "error" ? "triangle-alert" : "check"}
              size={16}
            />
            {toast.text}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Export ────────────────────────────────────────────────────────────────
export function SaludAnimalPage() {
  return (
    <AppLayout activeNav="salud">
      <SaludContent />
    </AppLayout>
  );
}
