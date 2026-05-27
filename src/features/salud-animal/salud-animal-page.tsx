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
import { useAnimales } from "@/hooks/useAnimales";
import { useInsumos } from "@/hooks/useInsumos";
import type { Insumo } from "@/features/insumos/types";
import { useRole } from "@/hooks/useRole";
import { useTrialGuard } from "@/hooks/useTrialGuard";
import { TrialBlockModal } from "@/components/shared/TrialBlockModal";
import { patchAnimalNote } from "@/features/animales/animalesService";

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
  | { kind: "new"; animalId?: string }
  | { kind: "edit"; row: VacunaRecord }
  | { kind: "delete"; row: VacunaRecord };

// ── Constants ─────────────────────────────────────────────────────────────
const TODAY_ISO = new Date().toISOString().slice(0, 10);
const TODAY = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00");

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
      raza: "—",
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



// ── AlertStrip ────────────────────────────────────────────────────────────
function AlertStrip({ historial }: { historial: VacunaRecord[] }) {
  const expired = historial.filter((r) => r.is_expired);
  const dueSoon = historial.filter((r) => r.is_due_soon);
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
            · Próximas a vencer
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
          <Icon name="plus" size={20} />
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
          <Icon name="plus" size={15} />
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
    if (r.is_expired) {
      const rel = relDays(r.proxima) ?? { kind: "overdue" as const, text: "Vencida", days: -1 };
      overdue.push({ ...r, rel });
    } else if (r.is_due_soon) {
      const rel = relDays(r.proxima) ?? { kind: "future" as const, text: fmtDate(r.proxima), days: 999 };
      upcoming.push({ ...r, rel });
    }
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

// ── CSV helpers ───────────────────────────────────────────────────────────
function csvEsc(v: unknown): string {
  const s = v == null ? '' : String(v)
  return /[,"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function triggerDownload(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: filename })
  document.body.appendChild(a); a.click(); document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}


// ── HistorialTab ──────────────────────────────────────────────────────────
function HistorialTab({
  historial,
  animals,
  vets,
  onNew,
  onEdit,
  onDelete,
  canWrite,
  canDelete,
}: {
  historial: VacunaRecord[];
  animals: AnimalSimple[];
  vets: Usuario[];
  onNew: (animalId?: string) => void;
  onEdit: (r: VacunaRecord) => void;
  onDelete: (r: VacunaRecord) => void;
  canWrite?: boolean;
  canDelete?: boolean;
}) {
  const fmtCOP = (v?: number | null) => v != null ? `$${Number(v).toLocaleString('es-CO')}` : '—';
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  useEffect(() => { setPage(1) }, [q])

  const animalMap = useMemo(() => new Map(animals.map(a => [a._uuid, a])), [animals]);
  const vetMap = useMemo(() => new Map(vets.map(v => [v._uuid, v.nombre])), [vets]);

  const filtered = useMemo(() => {
    let rows = [...historial];
    if (q) {
      const t = q.toLowerCase();
      rows = rows.filter(r => {
        const a = animalMap.get(r.animalId);
        return (
          r.vacuna.toLowerCase().includes(t) ||
          a?.nombre.toLowerCase().includes(t) ||
          a?.id.toLowerCase().includes(t)
        );
      });
    }
    return rows.sort((a, b) => b.aplicada.localeCompare(a.aplicada));
  }, [historial, q, animalMap]);

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);
  const hasActions = canWrite || canDelete;

  const RESULTADO_STYLE: Record<string, string> = {
    exitoso: "bg-success-100 text-success-foreground border-success-300",
    "reacción": "bg-destructive-100 text-destructive-900 border-destructive-300",
    pendiente: "bg-muted text-muted-foreground border-border",
  };

  const thCls = "bg-muted border-b border-border text-left px-4 py-3.5 text-xs font-semibold text-muted-foreground whitespace-nowrap";

  return (
    <div className="flex flex-col gap-4 h-full">
      {/* Toolbar */}
      <div className="flex flex-col gap-2 min-[900px]:flex-row min-[900px]:items-center min-[900px]:justify-between w-full shrink-0">
        <div className="flex-1 min-w-0 min-[900px]:min-w-[240px] min-[900px]:max-w-[600px]">
          <Input
            iconLeft={<Icon name="search" size={16} />}
            placeholder="Buscar animal o vacuna…"
            value={q}
            onChange={(e) => setQ((e.target as HTMLInputElement).value)}
          />
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <Button variant="secondary" size="md" iconLeft={<Icon name="x" size={15} />}
            disabled={!q} onClick={() => setQ("")}>
            <span className="hidden sm:inline">Limpiar</span>
          </Button>
          {canWrite && (
            <Button variant="primary" size="md" iconLeft={<Icon name="plus" size={15} />}
              onClick={() => onNew()}>
              <span className="hidden sm:inline">Registrar vacuna</span>
            </Button>
          )}
        </div>
      </div>

      {historial.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-2 py-16 text-center text-sm text-muted-foreground">
          <Icon name="plus" size={36} className="text-muted-foreground/30 mb-1" />
          <p className="text-base font-semibold text-foreground">No hay vacunas registradas</p>
          <p>Registrá la primera vacunación para verla aquí.</p>
          {canWrite && (
            <Button variant="primary" size="md" iconLeft={<Icon name="plus" size={15} />} className="mt-2" onClick={() => onNew()}>
              Registrar vacuna
            </Button>
          )}
        </div>
      ) : (
        <>
          <p className="text-xs text-muted-foreground shrink-0">
            {filtered.length !== historial.length
              ? `${filtered.length} de ${historial.length} registros`
              : `${historial.length} ${historial.length === 1 ? "registro" : "registros"} en total`}
          </p>

          {/* Mobile cards */}
          <div className="lg:hidden space-y-3 overflow-y-auto flex-1">
            {filtered.length === 0 ? (
              <div className="py-16 text-center text-sm text-muted-foreground">
                <p className="text-base font-semibold mb-1">Sin resultados</p>
                <Button variant="ghost" size="sm" className="mt-2" onClick={() => setQ("")}>Limpiar</Button>
              </div>
            ) : paginated.map(r => {
              const a = animalMap.get(r.animalId);
              const proxRel = relDays(r.proxima);
              return (
                <div key={r._uuid} className="bg-card border border-border rounded-lg p-4 shadow-xs space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-foreground text-sm">{r.vacuna}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{a?.nombre ?? '—'} · <span className="font-mono">{a?.id ?? '—'}</span></p>
                    </div>
                    <span className={cn("inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap", RESULTADO_STYLE[r.resultado] ?? RESULTADO_STYLE.pendiente)}>
                      {r.resultado}
                    </span>
                  </div>
                  <div className="text-xs space-y-1 pt-2 border-t border-border">
                    <div className="flex justify-between"><span className="text-muted-foreground">Aplicada</span><span>{fmtDate(r.aplicada)}</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Próxima</span>
                      <span className={cn(proxRel?.kind === "overdue" && "text-destructive-700 font-semibold", (proxRel?.kind === "today" || proxRel?.kind === "tomorrow") && "text-warning-700 font-semibold")}>
                        {fmtDate(r.proxima)}
                      </span>
                    </div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Dosis</span><span>{r.dosis} {r.unidad}</span></div>
                    {r.treatment_cost != null && <div className="flex justify-between"><span className="text-muted-foreground">Costo</span><span>{fmtCOP(r.treatment_cost)}</span></div>}
                    {vetMap.get(r.veterinario) && <div className="flex justify-between"><span className="text-muted-foreground">Veterinario</span><span>{vetMap.get(r.veterinario)}</span></div>}
                  </div>
                  {hasActions && (
                    <div className="flex gap-2 pt-2 border-t border-border">
                      {canWrite && (
                        <button onClick={() => onEdit(r)}
                          className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-foreground bg-muted rounded-md hover:bg-border transition-colors cursor-pointer">
                          <Icon name="pencil" size={13} /> Editar
                        </button>
                      )}
                      {canDelete && (
                        <button onClick={() => onDelete(r)}
                          className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-destructive bg-destructive-100 rounded-md hover:bg-destructive-200 transition-colors cursor-pointer">
                          <Icon name="trash-2" size={13} /> Eliminar
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            <Pagination total={filtered.length} pageSize={pageSize} page={page} onPage={setPage} onPageSize={setPageSize} />
          </div>

          {/* Desktop table */}
          <div className="hidden lg:flex lg:flex-col flex-1 min-h-0 bg-card border border-border rounded-lg shadow-xs overflow-hidden">
            <div className="overflow-auto flex-1 min-h-0">
              <table className="w-full border-collapse text-sm">
                <thead className="sticky top-0 z-[35]">
                  <tr>
                    <th className={thCls}>Animal</th>
                    <th className={thCls}>Vacuna</th>
                    <th className={thCls}>Aplicada</th>
                    <th className={thCls}>Próxima dosis</th>
                    <th className={thCls}>Dosis</th>
                    <th className={thCls}>Resultado</th>
                    <th className={thCls}>Veterinario</th>
                    <th className={cn(thCls, "text-right")}>Costo</th>
                    {hasActions && <th className="bg-muted border-b border-border text-right px-4 py-3.5 text-xs font-semibold text-muted-foreground whitespace-nowrap">Acciones</th>}
                  </tr>
                </thead>
                <tbody>
                  {filtered.length === 0 ? (
                    <tr><td colSpan={9} className="px-4 py-16 text-center text-sm text-muted-foreground">
                      <p className="font-semibold mb-1">Sin resultados</p>
                      <Button variant="ghost" size="sm" className="mt-2" onClick={() => setQ("")}>Limpiar</Button>
                    </td></tr>
                  ) : paginated.map(r => {
                    const a = animalMap.get(r.animalId);
                    const proxRel = relDays(r.proxima);
                    return (
                      <tr key={r._uuid} className="border-b border-border last:border-0 hover:bg-muted/50 transition-colors duration-[120ms]">
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-foreground">{a?.nombre ?? '—'}</p>
                          <p className="text-xs text-muted-foreground font-mono mt-0.5">{a?.id ?? '—'}</p>
                        </td>
                        <td className="px-4 py-3.5 font-medium">{r.vacuna}</td>
                        <td className="px-4 py-3.5 text-sm whitespace-nowrap">{fmtDate(r.aplicada)}</td>
                        <td className="px-4 py-3.5 text-sm whitespace-nowrap">
                          <span className={cn(
                            proxRel?.kind === "overdue" && "text-destructive-700 font-semibold",
                            (proxRel?.kind === "today" || proxRel?.kind === "tomorrow") && "text-warning-700 font-semibold",
                          )}>
                            {fmtDate(r.proxima)}
                            {proxRel && <span className="block text-[10px] font-normal opacity-70">{proxRel.text}</span>}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-sm whitespace-nowrap">{r.dosis} {r.unidad}</td>
                        <td className="px-4 py-3.5">
                          <span className={cn("inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap", RESULTADO_STYLE[r.resultado] ?? RESULTADO_STYLE.pendiente)}>
                            {r.resultado}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-sm text-muted-foreground whitespace-nowrap">{vetMap.get(r.veterinario) ?? '—'}</td>
                        <td className="px-4 py-3.5 text-right text-sm tabular-nums text-muted-foreground whitespace-nowrap">{fmtCOP(r.treatment_cost)}</td>
                        {hasActions && (
                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            {canWrite && (
                              <button onClick={() => onEdit(r)} title="Editar"
                                className="w-[30px] h-[30px] rounded-md inline-flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer">
                                <Icon name="pencil" size={15} />
                              </button>
                            )}
                            {canDelete && (
                              <button onClick={() => onDelete(r)} title="Eliminar"
                                className="w-[30px] h-[30px] rounded-md inline-flex items-center justify-center text-destructive hover:bg-destructive-100 transition-colors cursor-pointer">
                                <Icon name="trash-2" size={15} />
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination total={filtered.length} pageSize={pageSize} page={page} onPage={setPage} onPageSize={setPageSize} />
          </div>
        </>
      )}
    </div>
  );
}

// ── PorAnimalTab ──────────────────────────────────────────────────────────
function buildAnimalSummary(animal: AnimalSimple, historial: VacunaRecord[]) {
  const own = historial.filter((h) => h.animalId === animal._uuid);
  const sorted = [...own].sort((a, b) => (a.aplicada < b.aplicada ? 1 : -1));
  const ultima = sorted[0]?.aplicada || null;
  const next = own
    .map((h) => ({ p: h.proxima, d: parseISO(h.proxima), vacuna: h.vacuna }))
    .filter((x) => x.d && x.d >= TODAY)
    .sort((a, b) => a.d!.getTime() - b.d!.getTime());
  const hasExpired = own.some((h) => h.is_expired);
  const hasDueSoon = own.some((h) => h.is_due_soon);
  return { total: own.length, ultima, proxima: next[0]?.p || null, proximaVacuna: next[0]?.vacuna || null, hasExpired, hasDueSoon };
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

function PorAnimalTab({
  historial,
  animals,
  onNew,
  showToast,
  canWrite,
  onDetail,
  onNote,
}: {
  historial: VacunaRecord[];
  animals: AnimalSimple[];
  onNew: (animalId?: string) => void;
  showToast: (text: string, kind?: "ok" | "error") => void;
  canWrite?: boolean;
  onDetail: (a: AnimalSimple) => void;
  onNote: (a: AnimalSimple) => void;
}) {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  useEffect(() => { setPage(1) }, [q])

  const base = useMemo(
    () => animals.filter(a => a.estado !== "Fallecido"),
    [animals],
  );

  const filtered = useMemo(() => {
    let rows = base;
    if (q) {
      const t = q.toLowerCase();
      rows = rows.filter(a =>
        a.nombre.toLowerCase().includes(t) ||
        a.id.toLowerCase().includes(t) ||
        a.especie.toLowerCase().includes(t),
      );
    }
    return [...rows].sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [base, q]);

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);
  const hasFilter = !!q;

  function clearFilters() { setQ(""); }

  function handleExport() {
    const head = "Código,Nombre,Especie,Estado,Total_vacunas,Última_vacuna,Próxima_dosis";
    const body = filtered.map(a => {
      const s = buildAnimalSummary(a, historial);
      return [a.id, a.nombre, a.especie, a.estado, s.total, s.ultima ?? "", s.proxima ?? ""].map(csvEsc).join(",");
    }).join("\n");
    triggerDownload(`animales_salud_${new Date().toISOString().slice(0, 10)}.csv`, head + "\n" + body);
    showToast(`Exportados ${filtered.length} animales`);
  }

  const thCls = "bg-muted border-b border-border text-left px-4 py-3.5 text-xs font-semibold text-muted-foreground whitespace-nowrap";

  return (
    <div className="flex flex-col gap-4 h-full">
      {/* Toolbar */}
      <div className="flex flex-col gap-2 min-[900px]:flex-row min-[900px]:items-center min-[900px]:justify-between w-full shrink-0">
        <div className="flex-1 min-w-0 min-[900px]:min-w-[240px] min-[900px]:max-w-[600px]">
          <Input
            iconLeft={<Icon name="search" size={16} />}
            placeholder="Buscar nombre, código o especie…"
            value={q}
            onChange={(e) => setQ((e.target as HTMLInputElement).value)}
          />
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <Button variant="secondary" size="md" iconLeft={<Icon name="upload" size={15} />}
            disabled={filtered.length === 0} onClick={handleExport}>
            <span className="hidden sm:inline">Exportar CSV</span>
          </Button>
          <Button variant="secondary" size="md" iconLeft={<Icon name="x" size={15} />}
            disabled={!hasFilter} onClick={clearFilters}>
            <span className="hidden sm:inline">Limpiar filtros</span>
          </Button>
          {canWrite && (
            <Button variant="primary" size="md" iconLeft={<Icon name="plus" size={15} />}
              onClick={() => onNew()}>
              <span className="hidden sm:inline">Registrar vacuna</span>
            </Button>
          )}
        </div>
      </div>
      {/* Mobile cards */}
      <div className="lg:hidden space-y-3 overflow-y-auto flex-1">
        {filtered.length === 0 ? (
          <div className="py-16 text-center text-sm text-muted-foreground">
            <p className="text-base font-semibold mb-1">Sin resultados</p>
            <p>Ajustá los filtros para ver animales.</p>
            {hasFilter && <Button variant="ghost" size="sm" className="mt-3" onClick={clearFilters}>Limpiar filtros</Button>}
          </div>
        ) : paginated.map(a => {
          const s = buildAnimalSummary(a, historial);
          return (
            <div key={a._uuid} className="bg-card border border-border rounded-lg p-4 shadow-xs space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-foreground">{a.nombre}</p>
                  <p className="text-xs text-muted-foreground font-mono">{a.id} · {a.especie}</p>
                </div>
                <AnimalStateBadge estado={a.estado} />
              </div>
              <div className="text-xs space-y-1 pt-2 border-t border-border">
                <div className="flex justify-between"><span className="text-muted-foreground">Vacunas</span><span className="font-semibold">{s.total}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Próxima vacuna</span><span>{s.proximaVacuna || '—'}</span></div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Próxima</span>
                  <span className={cn("text-right", s.hasExpired && "text-destructive-700 font-semibold", s.hasDueSoon && "text-warning-700 font-semibold")}>
                    {fmtDate(s.proxima ?? "")}
                  </span>
                </div>
              </div>
              <div className="flex gap-2 pt-2 border-t border-border">
                <button onClick={() => onDetail(a)}
                  className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-foreground bg-muted rounded-md hover:bg-border transition-colors cursor-pointer">
                  <Icon name="eye" size={13} /> Ver detalles
                </button>
                <button onClick={() => onNote(a)}
                  className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-foreground bg-muted rounded-md hover:bg-border transition-colors cursor-pointer">
                  <Icon name="pencil" size={13} /> Nota
                </button>
                {canWrite && (
                  <button onClick={() => onNew(a._uuid)}
                    className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-primary bg-primary-50 rounded-md hover:bg-primary-100 border border-primary-200 transition-colors cursor-pointer">
                    <Icon name="plus" size={13} /> Vacuna
                  </button>
                )}
              </div>
            </div>
          );
        })}
        <Pagination total={filtered.length} pageSize={pageSize} page={page} onPage={setPage} onPageSize={setPageSize} />
      </div>

      {/* Desktop table */}
      <div className="hidden lg:flex lg:flex-col flex-1 min-h-0 bg-card border border-border rounded-lg shadow-xs overflow-hidden">
        <div className="overflow-auto flex-1 min-h-0">
          <table className="w-full border-collapse text-sm">
            <thead className="sticky top-0 z-[35]">
              <tr>
                <th className={thCls}>Animal</th>
                <th className={thCls}>Tipo</th>
                <th className={thCls}>Raza</th>
                <th className={thCls}>Estado</th>
                <th className={cn(thCls, "text-right")}>Vacunas</th>
                <th className={thCls}>Próxima vacuna</th>
                <th className={thCls}>Próxima dosis</th>
                <th className="bg-muted border-b border-border text-right px-4 py-3.5 text-xs font-semibold text-muted-foreground whitespace-nowrap">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr><td colSpan={8}>
                  <div className="py-16 text-center text-sm text-muted-foreground">
                    <p className="text-base font-semibold mb-1">Sin resultados</p>
                    <p>Ajustá los filtros para ver animales.</p>
                    {hasFilter && <Button variant="ghost" size="sm" className="mt-3" onClick={clearFilters}>Limpiar filtros</Button>}
                  </div>
                </td></tr>
              )}
              {paginated.map(a => {
                const s = buildAnimalSummary(a, historial);
                return (
                  <tr key={a._uuid} className="border-b border-border last:border-0 hover:bg-muted/50 transition-colors duration-[120ms]">
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-foreground">{a.nombre}</p>
                    </td>
                    <td className="px-4 py-3.5 text-sm">
                      <p>{a.especie}</p>
                      <p className="text-xs text-muted-foreground font-mono mt-0.5">{a.id}</p>
                    </td>
                    <td className="px-4 py-3.5 text-sm">{a.raza || '—'}</td>
                    <td className="px-4 py-3.5"><AnimalStateBadge estado={a.estado} /></td>
                    <td className="px-4 py-3.5 text-right font-semibold">{s.total}</td>
                    <td className="px-4 py-3.5 text-sm">{s.proximaVacuna || '—'}</td>
                    <td className="px-4 py-3.5 text-sm whitespace-nowrap">
                      <span className={cn(
                        s.hasExpired && "text-destructive-700 font-semibold",
                        s.hasDueSoon && "text-warning-700 font-semibold",
                      )}>
                        {fmtDate(s.proxima ?? "")}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <button onClick={() => onDetail(a)} title="Ver detalles"
                        className="w-[30px] h-[30px] rounded-md inline-flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-[120ms] cursor-pointer">
                        <Icon name="eye" size={15} />
                      </button>
                      <button onClick={() => onNote(a)} title="Agregar nota"
                        className="w-[30px] h-[30px] rounded-md inline-flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-[120ms] cursor-pointer">
                        <Icon name="pencil" size={15} />
                      </button>
                      {canWrite && (
                        <button onClick={() => onNew(a._uuid)} title="Registrar vacuna"
                          className="w-[30px] h-[30px] rounded-md inline-flex items-center justify-center text-primary hover:bg-primary-50 transition-colors duration-[120ms] cursor-pointer">
                          <Icon name="plus" size={15} />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination total={filtered.length} pageSize={pageSize} page={page} onPage={setPage} onPageSize={setPageSize} />
      </div>
    </div>
  );
}

// ── DatePickerInput ───────────────────────────────────────────────────────
const MONTH_NAMES_ES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']
const DAY_NAMES_ES   = ['Lu','Ma','Mi','Ju','Vi','Sa','Do']

function DatePickerInput({ value, onChange, max, className }: { value: string; onChange: (v: string) => void; max?: string; className?: string }) {
  const [open, setOpen]    = useState(false)
  const triggerRef         = useRef<HTMLButtonElement>(null)
  const [rect, setRect]    = useState<DOMRect | null>(null)
  const parsed             = value ? new Date(value + 'T12:00:00') : null
  const today              = new Date()
  const maxDate            = max ? new Date(max + 'T12:00:00') : null
  const [viewYear, setVY]  = useState(parsed?.getFullYear() ?? today.getFullYear())
  const [viewMonth, setVM] = useState(parsed?.getMonth() ?? today.getMonth())

  const openPicker = () => {
    setRect(triggerRef.current?.getBoundingClientRect() ?? null)
    if (parsed) { setVY(parsed.getFullYear()); setVM(parsed.getMonth()) }
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!(e.target as Element)?.closest('[data-dp-drop]') && !(e.target as Element)?.closest('[data-dp-trigger]'))
        setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const prevMonth = () => viewMonth === 0 ? (setVY(y => y - 1), setVM(11)) : setVM(m => m - 1)
  const nextMonth = () => viewMonth === 11 ? (setVY(y => y + 1), setVM(0)) : setVM(m => m + 1)
  const firstDow  = (new Date(viewYear, viewMonth, 1).getDay() + 6) % 7
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
  const cells: (number | null)[] = [...Array(firstDow).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)]

  const selectDay = (day: number) => {
    const mm = String(viewMonth + 1).padStart(2, '0')
    const dd = String(day).padStart(2, '0')
    onChange(`${viewYear}-${mm}-${dd}`)
    setOpen(false)
  }

  const isSelected  = (day: number) => parsed?.getFullYear() === viewYear && parsed?.getMonth() === viewMonth && parsed?.getDate() === day
  const isToday     = (day: number) => today.getFullYear() === viewYear && today.getMonth() === viewMonth && today.getDate() === day
  const isDisabled  = (day: number) => !!maxDate && new Date(viewYear, viewMonth, day) > maxDate
  const display     = parsed ? `${String(parsed.getDate()).padStart(2,'0')}/${String(parsed.getMonth()+1).padStart(2,'0')}/${parsed.getFullYear()}` : ''

  return (
    <div className="relative">
      <button type="button" ref={triggerRef} data-dp-trigger=""
        onClick={open ? () => setOpen(false) : openPicker}
        className={cn(
          'h-[38px] w-full px-3 border border-border rounded-md text-sm bg-card text-left flex items-center justify-between gap-2',
          'transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring cursor-pointer',
          open && 'border-primary ring-[3px] ring-ring',
          className,
        )}
      >
        <span className={display ? 'text-foreground' : 'text-muted-foreground'}>{display || 'DD/MM/AAAA'}</span>
        <Icon name="calendar" size={15} className="text-muted-foreground shrink-0" />
      </button>
      {open && rect && createPortal(
        <div data-dp-drop=""
          style={{ position: 'fixed', top: rect.bottom + 4, left: rect.left, width: 280, zIndex: 9999 }}
          className="bg-card border border-border rounded-lg shadow-xl overflow-hidden animate-tc-fade-up">
          <div className="flex items-center justify-between px-3 py-2 border-b border-border">
            <button type="button" onClick={prevMonth} className="p-1 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground">
              <Icon name="chevron-left" size={16} />
            </button>
            <span className="text-sm font-semibold text-foreground select-none">
              {MONTH_NAMES_ES[viewMonth]} {viewYear}
            </span>
            <button type="button" onClick={nextMonth} className="p-1 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground">
              <Icon name="chevron-right" size={16} />
            </button>
          </div>
          <div className="grid grid-cols-7 px-2 pt-2 pb-0.5">
            {DAY_NAMES_ES.map(d => (
              <div key={d} className="text-center text-[11px] font-semibold text-muted-foreground py-1 select-none">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 px-2 pb-2 gap-y-0.5">
            {cells.map((day, i) =>
              day === null ? <div key={`e-${i}`} /> : (
                <button key={day} type="button" disabled={isDisabled(day)}
                  onMouseDown={() => !isDisabled(day) && selectDay(day)}
                  className={cn(
                    'w-8 h-8 mx-auto rounded-full text-xs font-medium flex items-center justify-center transition-colors duration-[100ms] select-none',
                    isSelected(day) && 'bg-primary text-primary-foreground',
                    !isSelected(day) && isToday(day) && 'border border-primary text-primary font-semibold',
                    !isSelected(day) && !isToday(day) && !isDisabled(day) && 'text-foreground hover:bg-muted cursor-pointer',
                    isDisabled(day) && 'text-muted-foreground/30 cursor-not-allowed',
                  )}
                >
                  {day}
                </button>
              )
            )}
          </div>
        </div>,
        document.body,
      )}
    </div>
  )
}

// ── CustomSelect ─────────────────────────────────────────────────────────
function CustomSelect({ value, onChange, options, placeholder, searchable, disabled }: {
  value: string; onChange: (v: string) => void
  options: Array<{ label: string; value: string; sub?: string }>
  placeholder?: string; searchable?: boolean; disabled?: boolean
}) {
  const [open, setOpen]     = useState(false)
  const [search, setSearch] = useState('')
  const triggerRef          = useRef<HTMLButtonElement>(null)
  const [rect, setRect]     = useState<DOMRect | null>(null)
  const selected = options.find(o => o.value === value)

  useEffect(() => {
    if (!open) { setSearch(''); return }
    const close = (e: MouseEvent) => {
      if (!(e.target as Element)?.closest('[data-csel-drop]') && !(e.target as Element)?.closest('[data-csel-trigger]'))
        setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const filtered = searchable && search.trim()
    ? options.filter(o => o.label.toLowerCase().includes(search.toLowerCase()) || (o.sub ?? '').toLowerCase().includes(search.toLowerCase()))
    : options

  return (
    <div className="relative w-full">
      <button
        type="button"
        ref={triggerRef}
        data-csel-trigger=""
        disabled={disabled}
        onClick={() => {
          setRect(triggerRef.current?.getBoundingClientRect() ?? null)
          setOpen(o => !o)
        }}
        className={cn(
          'h-[38px] w-full px-3 border border-border rounded-md text-sm bg-card text-left flex items-center justify-between gap-2',
          'transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring cursor-pointer',
          open && 'border-primary ring-[3px] ring-ring',
          disabled && 'opacity-50 cursor-not-allowed bg-muted',
        )}
      >
        <span className={cn('truncate', selected ? 'text-foreground' : 'text-muted-foreground')}>
          {selected?.label ?? placeholder ?? '—'}
        </span>
        <Icon name="chevron-down" size={14} className={cn('text-muted-foreground shrink-0 transition-transform duration-200', open && 'rotate-180')} />
      </button>
      {open && rect && createPortal(
        <div
          data-csel-drop=""
          style={{ position: 'fixed', top: rect.bottom + 4, left: rect.left, width: Math.max(rect.width, 220), zIndex: 9999 }}
          className="bg-card border border-border rounded-lg shadow-xl overflow-hidden animate-tc-fade-up flex flex-col"
        >
          {searchable && (
            <div className="px-2 pt-2 pb-1 border-b border-border">
              <input
                autoFocus
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Buscar…"
                className="w-full h-7 px-2 text-xs border border-border rounded focus:outline-none focus:border-primary bg-muted"
              />
            </div>
          )}
          <div className="max-h-52 overflow-y-auto">
            {filtered.length === 0 && (
              <p className="px-3 py-4 text-xs text-muted-foreground italic text-center">Sin resultados</p>
            )}
            {filtered.map(o => (
              <button
                key={o.value}
                type="button"
                onMouseDown={() => { onChange(o.value); setOpen(false) }}
                className={cn(
                  'w-full px-3 py-2 text-sm text-left cursor-pointer transition-colors duration-[100ms] flex items-center justify-between gap-2',
                  o.value === value ? 'bg-primary/10 text-primary font-semibold' : 'text-foreground hover:bg-muted',
                )}
              >
                <span className="truncate">{o.label}</span>
                {o.sub && <span className="text-xs text-muted-foreground shrink-0">{o.sub}</span>}
              </button>
            ))}
          </div>
        </div>,
        document.body,
      )}
    </div>
  )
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
  supply_used: string;
  quantity_used: string;
};

function VacunaForm({
  initial,
  defaultAnimalId,
  records,
  animals,
  vets,
  onCancel,
  onSave,
  isAdmin,
  currentUserId,
  insumos,
}: {
  initial?: VacunaRecord;
  defaultAnimalId?: string;
  records: VacunaRecord[];
  animals: AnimalSimple[];
  vets: Usuario[];
  onCancel: () => void;
  onSave: (r: VacunaRecord) => void;
  isAdmin: boolean;
  currentUserId: string;
  insumos: Insumo[];
}) {
  const [d, setD] = useState<VacunaDraft>(() =>
    initial
      ? {
          ...initial,
          dosis: String(initial.dosis),
          treatment_cost: String(initial.treatment_cost ?? ''),
          supply_used: initial.supply_used ?? '',
          quantity_used: String(initial.quantity_used ?? ''),
        }
      : {
          _uuid: '',
          id: nextId(records),
          animalId: defaultAnimalId ?? animals[0]?._uuid ?? "",
          vacuna: VACUNAS[0],
          aplicada: TODAY_ISO,
          dosis: "5",
          unidad: "ml",
          veterinario: isAdmin ? '' : currentUserId,
          proxima: "",
          resultado: "exitoso",
          treatment_cost: "",
          supply_used: "",
          quantity_used: "",
        },
  );
  const initialRef = useRef(d)
  const isDirty = JSON.stringify(d) !== JSON.stringify(initialRef.current)

  const set = (k: keyof VacunaDraft, v: string) =>
    setD((p) => ({ ...p, [k]: v }));

  const vacunaInsumos = insumos.filter(i => i.categoria === 'Vacuna' && i.cantidad > 0)
  const matchedVacInsumo = vacunaInsumos.find(i => i.nombre === d.vacuna) ?? null
  const stockExceeded = matchedVacInsumo !== null && Number(d.dosis) > matchedVacInsumo.cantidad

  const valid =
    d.animalId &&
    d.vacuna.trim() &&
    d.aplicada &&
    d.proxima &&
    Number(d.dosis) > 0 &&
    d.veterinario &&
    !stockExceeded &&
    (!d.supply_used || !!d.quantity_used) &&
    (!d.quantity_used || !!d.supply_used);

  const fldCls = cn(
    "w-full h-[38px] px-3 border border-border rounded-md text-sm text-foreground bg-card",
    "transition-[border-color,box-shadow] duration-[120ms]",
    "focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring",
  );
  const lblCls = "text-xs font-semibold text-muted-foreground";
  const row = (lbl: string, children: React.ReactNode, required = false) => (
    <div className="flex flex-col gap-1.5">
      <label className={lblCls}>
        {lbl}{required && <span className="text-destructive ml-0.5">*</span>}
      </label>
      {children}
    </div>
  );
  return (
    <>
      <div className="px-4 py-4 md:px-6 md:py-5 border-b border-border shrink-0">
        <h2 className="text-xl font-bold text-foreground tracking-tight">
          {initial ? "Editar vacunación" : "Registrar vacuna"}
        </h2>
        {defaultAnimalId ? (() => {
          const a = animals.find(x => x._uuid === d.animalId)
          if (!a) return null
          return (
            <div className="mt-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground leading-snug truncate">{a.nombre}</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  <span className="font-mono">{a.id}</span>
                  {a.especie && <> · {a.especie}</>}
                  {a.raza && <> · {a.raza}</>}
                </p>
              </div>
              <AnimalStateBadge estado={a.estado} />
            </div>
          )
        })() : (
          <p className="text-sm text-muted-foreground mt-1">
            {initial ? "Actualiza los detalles del registro." : "Registra una vacunación aplicada al animal."}
          </p>
        )}
      </div>
      <div className="px-4 py-4 md:px-6 md:py-5 overflow-y-auto flex-1">
        {(() => {
          const sort = (arr: { label: string; value: string; sub?: string }[]) =>
            [...arr].sort((a, b) => a.label.localeCompare(b.label, 'es'))
          const supplyInsumos = insumos.filter(i => i.categoria === 'Medicamento' || i.categoria === 'Vacuna')
          const vacunaOptions = sort(
            vacunaInsumos.length > 0
              ? vacunaInsumos.map(i => ({ value: i.nombre, label: i.nombre, sub: `${i.cantidad} ${i.unidad}` }))
              : VACUNAS.map(v => ({ value: v, label: v }))
          )
          return (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-3.5">
              {!defaultAnimalId && row("Animal",
                <CustomSelect
                  value={d.animalId}
                  onChange={v => set('animalId', v)}
                  placeholder="— Seleccionar animal —"
                  searchable
                  options={sort(animals.map(a => ({ value: a._uuid, label: a.nombre, sub: `${a.id} · ${a.especie}` })))}
                />,
                true,
              )}
              {row("Vacuna",
                <div className="flex flex-col gap-1">
                  <CustomSelect
                    value={d.vacuna}
                    onChange={v => set('vacuna', v)}
                    placeholder="— Seleccionar vacuna —"
                    searchable
                    options={vacunaOptions}
                  />
                  {matchedVacInsumo && (
                    <p className={cn(
                      "text-xs",
                      stockExceeded ? "text-destructive-700 font-semibold" : "text-muted-foreground",
                    )}>
                      {stockExceeded
                        ? `⚠ Dosis supera stock disponible (${matchedVacInsumo.cantidad} ${matchedVacInsumo.unidad})`
                        : `Stock disponible: ${matchedVacInsumo.cantidad} ${matchedVacInsumo.unidad}`}
                    </p>
                  )}
                </div>,
                true,
              )}
              {row("Dosis",
                <div className="flex gap-2">
                  <input
                    className={cn(fldCls, stockExceeded && 'border-destructive-500 focus:border-destructive-500 focus:ring-destructive-200')}
                    type="number"
                    min="0"
                    step="0.5"
                    value={d.dosis}
                    onChange={e => set('dosis', e.target.value)}
                    style={{ flex: 1 }}
                  />
                  <div className="w-24 shrink-0">
                    <CustomSelect
                      value={d.unidad}
                      onChange={v => set('unidad', v)}
                      options={UNIDADES.map(u => ({ value: u, label: u }))}
                    />
                  </div>
                </div>,
                true,
              )}
              {row("Fecha aplicada",
                <DatePickerInput value={d.aplicada} onChange={v => set('aplicada', v)} max={TODAY_ISO} className="w-full" />,
                true,
              )}
              {row("Próxima dosis",
                <DatePickerInput value={d.proxima} onChange={v => set('proxima', v)} className="w-full" />,
                true,
              )}
              {row("Veterinario", isAdmin ? (
                <CustomSelect
                  value={d.veterinario}
                  onChange={v => set('veterinario', v)}
                  placeholder="— Seleccionar —"
                  searchable
                  options={sort(vets.map(v => ({ value: v._uuid, label: v.nombre })))}
                />
              ) : (
                <input
                  className={cn(fldCls, 'bg-muted text-muted-foreground cursor-not-allowed opacity-60')}
                  type="text"
                  value={vets.find(v => v._uuid === d.veterinario)?.nombre || ''}
                  disabled
                  readOnly
                />
              ), true)}
              {row("Resultado",
                <CustomSelect
                  value={d.resultado}
                  onChange={v => set('resultado', v as Resultado)}
                  options={RESULTADOS.map(r => ({ value: r, label: r.charAt(0).toUpperCase() + r.slice(1) }))}
                />,
                true,
              )}
              {row("Insumo usado",
                <CustomSelect
                  value={d.supply_used}
                  onChange={v => set('supply_used', v)}
                  placeholder="— Sin descuento de insumo —"
                  searchable
                  options={[
                    { value: '', label: '— Sin descuento de insumo —' },
                    ...sort(supplyInsumos.map(i => ({ value: i._uuid, label: i.nombre, sub: `${i.cantidad} ${i.unidad}` }))),
                  ]}
                />,
              )}
              {row(`Cantidad a descontar${d.supply_used && !d.quantity_used ? ' *' : ''}`,
                <input
                  className={cn(fldCls, !d.supply_used && 'opacity-50 cursor-not-allowed')}
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Ej. 5"
                  disabled={!d.supply_used}
                  value={d.quantity_used}
                  onChange={e => set('quantity_used', e.target.value)}
                />,
              )}
            </div>
          )
        })()}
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
              supply_used:    d.supply_used || null,
              quantity_used:  d.quantity_used === '' ? null : Number(d.quantity_used),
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
function SaludContent() {
  const { isAdmin, canWrite, canDelete } = useRole();
  const currentUserId = getCurrentUserUuid();
  const { isBlocked } = useTrialGuard();
  const [blockModal, setBlockModal] = useState(false);
  const guard = (action: () => void) => { if (isBlocked) { setBlockModal(true); return } action() }
  const {
    vacunas: data,
    vets,
    loading,
    error: fetchError,
    create,
    update,
    remove,
  } = useSaludAnimal();

  const { animals: animalesRaw } = useAnimales();
  const { insumos } = useInsumos();
  const animales: AnimalSimple[] = animalesRaw.map(a => ({
    _uuid: a._uuid,
    id: a.id,
    nombre: a.nombre,
    especie: a.tipo,
    raza: a.raza,
    estado: a.salud,
  }));

  const [tab, setTab] = useState<Tab>("alertas");
  const [modal, setModal] = useState<ModalState | null>(null);
  const [detailAnimal, setDetailAnimal] = useState<AnimalSimple | null>(null);
  const [noteAnimal, setNoteAnimal] = useState<AnimalSimple | null>(null);
  const [noteText, setNoteText] = useState("");
  const [noteProximaFecha, setNoteProximaFecha] = useState("");
  const [noteProximaDosis, setNoteProximaDosis] = useState("");
  const [noteProximaUnidad, setNoteProximaUnidad] = useState("ml");
  const [savingNote, setSavingNote] = useState(false);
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

  const expiredCount = data.filter((r) => r.is_expired).length;
  const soonCount = data.filter((r) => r.is_due_soon).length;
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
      <div>
        <h1 className="text-2xl font-bold text-foreground tracking-tight">
          Salud Animal
        </h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Gestiona vacunaciones y seguimiento sanitario por animal.
        </p>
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
            Alertas
            {alertBadge > 0 && (
              <span className="ml-1 px-1.5 py-px rounded-full text-[10px] font-bold bg-destructive-700 text-primary-900 leading-none">
                {alertBadge}
              </span>
            )}
          </button>
          <button
            className={tabCls("por-animal")}
            onClick={() => setTab("por-animal")}
          >
            Por animal
          </button>
          <button
            className={tabCls("historial")}
            onClick={() => setTab("historial")}
          >
            Historial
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
              vets={vets}
              onNew={(animalId) => guard(() => setModal({ kind: "new", animalId }))}
              onEdit={(row) => guard(() => setModal({ kind: "edit", row }))}
              onDelete={(row) => guard(() => setModal({ kind: "delete", row }))}
              canWrite={canWrite}
              canDelete={canDelete}
            />
          )}
          {tab === "por-animal" && (
            <PorAnimalTab
              historial={data}
              animals={animales}
              onNew={(animalId) => guard(() => setModal({ kind: "new", animalId }))}
              showToast={showToast}
              canWrite={canWrite}
              onDetail={(a) => setDetailAnimal(a)}
              onNote={(a) => {
                const full = animalesRaw.find(x => x._uuid === a._uuid);
                const upcoming = data
                  .filter(r => r.animalId === a._uuid)
                  .filter(r => { const d = parseISO(r.proxima); return d && d >= TODAY })
                  .sort((a2, b) => a2.proxima.localeCompare(b.proxima))[0];
                setNoteText(full?.note ?? "");
                setNoteProximaFecha(upcoming?.proxima ?? "");
                setNoteProximaDosis(upcoming ? String(upcoming.dosis) : "");
                setNoteProximaUnidad(upcoming?.unidad ?? "ml");
                setNoteAnimal(a);
              }}
            />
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
                defaultAnimalId={modal.kind === "new" ? modal.animalId : undefined}
                records={data}
                animals={animales}
                vets={vets}
                isAdmin={isAdmin}
                currentUserId={currentUserId}
                insumos={insumos}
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

      {/* ── Detail modal ──────────────────────────────────────────────── */}
      {detailAnimal && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-primary-900/40" onClick={() => setDetailAnimal(null)}>
          <div className="bg-card rounded-xl shadow-xl w-full max-w-[560px] max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden animate-tc-fade-up" onClick={e => e.stopPropagation()}>
            <div className="px-6 py-5 border-b border-border shrink-0 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-foreground tracking-tight">{detailAnimal.nombre}</h2>
                <p className="text-sm text-muted-foreground mt-0.5 font-mono">{detailAnimal.id} · {detailAnimal.especie}</p>
              </div>
              <AnimalStateBadge estado={detailAnimal.estado} />
            </div>
            <div className="px-6 py-5 overflow-y-auto flex-1">
              {(() => {
                const vacunas = data.filter(r => r.animalId === detailAnimal._uuid).sort((a, b) => b.aplicada.localeCompare(a.aplicada));
                const s = buildAnimalSummary(detailAnimal, data);
                return (
                  <>
                    <div className="grid grid-cols-3 gap-3 mb-5">
                      {[
                        { label: "Total vacunas", value: s.total },
                        { label: "Última", value: fmtDate(s.ultima ?? "") },
                        { label: "Próxima", value: fmtDate(s.proxima ?? "") },
                      ].map(({ label, value }) => (
                        <div key={label} className="bg-muted rounded-lg px-3 py-2.5">
                          <p className="text-[11px] text-muted-foreground font-medium">{label}</p>
                          <p className="text-sm font-semibold text-foreground mt-0.5">{value || "—"}</p>
                        </div>
                      ))}
                    </div>
                    {vacunas.length === 0 ? (
                      <p className="text-sm text-muted-foreground italic text-center py-6">Sin vacunas registradas.</p>
                    ) : (
                      <div className="border border-border rounded-lg overflow-hidden">
                        <table className="w-full text-xs border-collapse">
                          <thead>
                            <tr className="bg-muted border-b border-border">
                              <th className="text-left px-3 py-2 font-semibold text-muted-foreground">Vacuna</th>
                              <th className="text-left px-3 py-2 font-semibold text-muted-foreground">Aplicada</th>
                              <th className="text-left px-3 py-2 font-semibold text-muted-foreground">Próxima</th>
                              <th className="text-left px-3 py-2 font-semibold text-muted-foreground">Resultado</th>
                            </tr>
                          </thead>
                          <tbody>
                            {vacunas.map(r => (
                              <tr key={r._uuid} className="border-b border-border last:border-0 hover:bg-muted/40">
                                <td className="px-3 py-2 font-medium">{r.vacuna}</td>
                                <td className="px-3 py-2 whitespace-nowrap">{fmtDate(r.aplicada)}</td>
                                <td className="px-3 py-2 whitespace-nowrap">{fmtDate(r.proxima)}</td>
                                <td className="px-3 py-2 capitalize">{r.resultado}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
            <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
              {canWrite && (
                <Button variant="primary" size="md" iconLeft={<Icon name="plus" size={14} />}
                  onClick={() => { setDetailAnimal(null); guard(() => setModal({ kind: "new", animalId: detailAnimal._uuid })); }}>
                  Registrar vacuna
                </Button>
              )}
              <Button variant="secondary" onClick={() => setDetailAnimal(null)}>Cerrar</Button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* ── Note modal ────────────────────────────────────────────────── */}
      {noteAnimal && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center md:p-6 bg-primary-900/40" onClick={() => setNoteAnimal(null)}>
          <div className="bg-card md:rounded-xl shadow-xl w-full md:max-w-[560px] h-full md:h-auto md:max-h-[calc(100vh-48px)] flex flex-col overflow-hidden animate-tc-fade-up" onClick={e => e.stopPropagation()}>
            <div className="px-4 py-4 md:px-6 md:py-5 border-b border-border shrink-0">
              <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">Editar</h2>
              <p className="text-sm text-muted-foreground">Nota clínica o de seguimiento del animal.</p>
            </div>
            <div className="px-4 py-4 md:px-6 md:py-5 overflow-y-auto flex-1 space-y-4">
              {/* Animal header */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground leading-snug">{noteAnimal.nombre}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    <span className="font-mono">{noteAnimal.id}</span>
                    {noteAnimal.especie && <> · {noteAnimal.especie}</>}
                    {noteAnimal.raza && <> · {noteAnimal.raza}</>}
                  </p>
                </div>
                <AnimalStateBadge estado={noteAnimal.estado} />
              </div>
              {/* Fields */}
              {(() => {
                const s = buildAnimalSummary(noteAnimal, data);
                const iCls = "w-full h-[38px] px-3 border border-border rounded-md text-sm text-foreground bg-card transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring";
                const lCls = "text-xs font-semibold text-muted-foreground";
                return (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-3.5">
                    <div className="flex flex-col gap-1.5">
                      <label className={lCls}>Total vacunas</label>
                      <div className="h-[38px] px-3 border border-border/50 rounded-md text-sm font-semibold text-muted-foreground bg-muted flex items-center">
                        {s.total}
                      </div>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className={lCls}>Próxima vacuna</label>
                      <DatePickerInput value={noteProximaFecha} onChange={v => setNoteProximaFecha(v)} className="w-full" />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className={lCls}>Dosis</label>
                      <div className="flex gap-2">
                        <input
                          className={cn(iCls, 'flex-1')}
                          type="number"
                          min="0"
                          step="0.5"
                          placeholder="Ej. 5"
                          value={noteProximaDosis}
                          onChange={e => setNoteProximaDosis(e.target.value)}
                        />
                        <div className="w-24 shrink-0">
                          <CustomSelect
                            value={noteProximaUnidad}
                            onChange={v => setNoteProximaUnidad(v)}
                            options={UNIDADES.map(u => ({ value: u, label: u }))}
                          />
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className={lCls}>Nota</label>
                      <input
                        autoFocus
                        maxLength={500}
                        className={iCls}
                        value={noteText}
                        onChange={e => setNoteText(e.target.value)}
                        placeholder="Nota clínica o de seguimiento…"
                      />
                    </div>
                  </div>
                );
              })()}
            </div>
            <div className="flex justify-end gap-2.5 px-4 py-3 md:px-6 md:py-3.5 border-t border-border bg-muted shrink-0">
              <Button variant="secondary" onClick={() => setNoteAnimal(null)}>Cancelar</Button>
              <Button variant="primary" disabled={savingNote} onClick={async () => {
                setSavingNote(true);
                try {
                  const upcomingRecord = data
                    .filter(r => r.animalId === noteAnimal._uuid)
                    .filter(r => { const d = parseISO(r.proxima); return d && d >= TODAY })
                    .sort((a, b) => a.proxima.localeCompare(b.proxima))[0]
                  if (upcomingRecord && (
                    noteProximaFecha !== upcomingRecord.proxima ||
                    Number(noteProximaDosis) !== upcomingRecord.dosis ||
                    noteProximaUnidad !== upcomingRecord.unidad
                  )) {
                    await update({
                      ...upcomingRecord,
                      proxima:  noteProximaFecha  || upcomingRecord.proxima,
                      dosis:    noteProximaDosis !== '' ? Number(noteProximaDosis) : upcomingRecord.dosis,
                      unidad:   noteProximaUnidad || upcomingRecord.unidad,
                    })
                  }
                  await patchAnimalNote(noteAnimal._uuid, noteText);
                  setNoteAnimal(null);
                  showToast("Cambios guardados");
                } catch (e) {
                  showToast(e instanceof Error ? e.message : "Error al guardar", "error");
                } finally {
                  setSavingNote(false);
                }
              }}>
                {savingNote ? "Guardando…" : "Guardar"}
              </Button>
            </div>
          </div>
        </div>,
        document.body,
      )}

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
