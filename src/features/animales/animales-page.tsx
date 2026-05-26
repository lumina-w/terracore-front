import React, { useState, useMemo, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { Pagination } from "@/components/shared/Pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { Animal } from "@/features/animales/types";
import { importAnimales } from "@/features/animales/animalesService";
import type { ImportResult, ImportValidationError } from "@/features/animales/animalesService";
import { useAnimales } from "@/hooks/useAnimales";
import { useRole } from "@/hooks/useRole";
import { useTrialGuard } from "@/hooks/useTrialGuard";
import { TrialBlockModal } from "@/components/shared/TrialBlockModal";

interface RangeFilter {
  min: string;
  max: string;
}
type ColFilterVal = string | string[] | RangeFilter | null;

type ModalState =
  | { kind: "new" }
  | { kind: "edit"; row: Animal }
  | { kind: "delete"; row: Animal }
  | { kind: "import" };

const TODAY = new Date().toISOString().split('T')[0]
const TIPOS = ["Bovino", "Porcino", "Ovino", "Caprino", "Equino", "Avícola", "Otro"];
const SALUDES: Animal["salud"][] = [
  "Saludable",
  "En tratamiento",
  "Enfermo",
  "Cuarentena",
  "Fallecido",
];
const CSV_COLS = [
  "ID",
  "Nombre",
  "Tipo",
  "Raza",
  "Nacimiento",
  "Peso",
  "Salud",
  "Ubicacion",
  "Precio_adq",
];

// ── Helpers ────────────────────────────────────────────────────────────────
function fmtDate(iso: string) {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  return y && m && d ? `${d}/${m}/${y}` : "—";
}

function csvEscape(v: unknown) {
  const s = v == null ? "" : String(v);
  return /[,"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCSV(rows: Animal[]) {
  const head = CSV_COLS.join(",");
  const body = rows
    .map((r) =>
      [
        r.id,
        r.nombre,
        r.tipo,
        r.raza,
        r.nacimiento,
        r.peso,
        r.salud,
        r.ubicacion,
        r.purchase_price ?? '',
      ]
        .map(csvEscape)
        .join(","),
    )
    .join("\n");
  return head + "\n" + body;
}

function triggerDownload(filename: string, content: string) {
  const url = URL.createObjectURL(
    new Blob([content], { type: "text/csv;charset=utf-8" }),
  );
  const a = Object.assign(document.createElement("a"), {
    href: url,
    download: filename,
  });
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let cur: string[] = [],
    field = "",
    inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQ = false;
      } else field += c;
    } else {
      if (c === '"') inQ = true;
      else if (c === ",") {
        cur.push(field);
        field = "";
      } else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        cur.push(field);
        rows.push(cur);
        cur = [];
        field = "";
      } else field += c;
    }
  }
  if (field.length || cur.length) {
    cur.push(field);
    rows.push(cur);
  }
  return rows.filter((r) => r.some((x) => x.trim()));
}

// ── HealthBadge ────────────────────────────────────────────────────────────
function HealthBadge({ value }: { value: Animal["salud"] }) {
  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap",
        value === "Saludable" &&
          "bg-success-100 text-success-foreground border-success-300",
        value === "Enfermo" &&
          "bg-warning-100 text-warning-foreground border-warning-300",
        value === "En tratamiento" &&
          "bg-orange-100 text-orange-700 border-orange-300",
        value === "Cuarentena" && "bg-blue-100 text-blue-700 border-blue-300",
        value === "Fallecido" &&
          "bg-destructive-100 text-destructive-900 border-destructive-300",
      )}
    >
      {value}
    </span>
  );
}

// ── SelectNative ───────────────────────────────────────────────────────────
// ── FilterPopover ──────────────────────────────────────────────────────────
interface FilterPopoverProps {
  colLabel: string;
  kind: "text" | "range" | "multi" | "daterange";
  options?: string[];
  value: ColFilterVal;
  onChange: (v: ColFilterVal) => void;
  onClose: () => void;
}

const inputCls =
  "w-full h-8 px-2.5 text-xs border border-border rounded-md focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring";

function FilterPopover({
  colLabel,
  kind,
  options = [],
  value,
  onChange,
  onClose,
}: FilterPopoverProps) {
  const foot = (onClear: () => void) => (
    <div className="flex justify-between border-t border-border pt-2 mt-1">
      <button
        onClick={onClear}
        className="text-xs font-semibold text-muted-foreground px-1.5 py-1 rounded hover:bg-muted cursor-pointer"
      >
        Limpiar
      </button>
      <button
        onClick={onClose}
        className="text-xs font-semibold text-accent px-1.5 py-1 rounded hover:bg-muted cursor-pointer"
      >
        Listo
      </button>
    </div>
  );

  const baseBox =
    "absolute top-full left-0 mt-1.5 z-40 min-w-[220px] bg-card border border-border rounded-md shadow-lg p-2.5 flex flex-col gap-1.5";
  const title =
    "text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground px-1.5 pt-1 pb-0.5";

  if (kind === "text")
    return (
      <div className={baseBox}>
        <p className={title}>Contiene</p>
        <input
          autoFocus
          placeholder="Filtrar…"
          value={(value as string) || ""}
          onChange={(e) => onChange(e.target.value)}
          className={inputCls}
        />
        {foot(() => onChange(""))}
      </div>
    );

  if (kind === "range") {
    const v = (value as RangeFilter) || { min: "", max: "" };
    return (
      <div className={baseBox}>
        <p className={title}>{colLabel}</p>
        <div className="flex gap-2">
          <input
            type="number"
            placeholder="Mín"
            value={v.min}
            onChange={(e) => onChange({ ...v, min: e.target.value })}
            className={inputCls}
          />
          <input
            type="number"
            placeholder="Máx"
            value={v.max}
            onChange={(e) => onChange({ ...v, max: e.target.value })}
            className={inputCls}
          />
        </div>
        {foot(() => onChange({ min: "", max: "" }))}
      </div>
    );
  }

  if (kind === "daterange") {
    const v = (value as RangeFilter) || { min: "", max: "" };
    const dateCls = "w-full h-9 px-2.5 text-xs border border-border rounded-md focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring bg-card text-foreground cursor-pointer";
    return (
      <div className={baseBox}>
        <p className={title}>Rango de fechas</p>
        <div className="flex flex-col gap-2">
          <div className="flex flex-col gap-1">
            <span className="text-[11px] text-muted-foreground px-0.5">Desde</span>
            <input
              type="date"
              value={v.min}
              max={v.max || undefined}
              onChange={(e) => onChange({ ...v, min: e.target.value })}
              className={dateCls}
            />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[11px] text-muted-foreground px-0.5">Hasta</span>
            <input
              type="date"
              value={v.max}
              min={v.min || undefined}
              onChange={(e) => onChange({ ...v, max: e.target.value })}
              className={dateCls}
            />
          </div>
        </div>
        {foot(() => onChange({ min: "", max: "" }))}
      </div>
    );
  }

  const sel = Array.isArray(value) ? value : [];
  const toggle = (opt: string) =>
    onChange(sel.includes(opt) ? sel.filter((s) => s !== opt) : [...sel, opt]);
  return (
    <div className={baseBox}>
      <p className={title}>{colLabel}</p>
      <div className="max-h-60 overflow-y-auto flex flex-col">
        {options.map((opt) => (
          <Checkbox
            key={opt}
            checked={sel.includes(opt)}
            onCheckedChange={() => toggle(opt)}
            label={opt}
            className="px-2 py-1.5 rounded-md hover:bg-muted"
          />
        ))}
      </div>
      {foot(() => onChange([]))}
    </div>
  );
}

// ── ThSortable ─────────────────────────────────────────────────────────────
interface ThSortableProps {
  col: string;
  label: string;
  sortKey: string | null;
  sortDir: "asc" | "desc";
  onSort: (k: string) => void;
  filterKind?: "text" | "range" | "multi" | "daterange";
  filterOpts?: string[];
  filterValue: ColFilterVal;
  onFilterChange: (col: string, v: ColFilterVal) => void;
  openFilter: string | null;
  setOpenFilter: (k: string | null) => void;
  numeric?: boolean;
  className?: string;
}

function ThSortable({
  col,
  label,
  sortKey,
  sortDir,
  onSort,
  filterKind,
  filterOpts,
  filterValue,
  onFilterChange,
  openFilter,
  setOpenFilter,
  numeric,
  className,
}: ThSortableProps) {
  const isActive = sortKey === col;
  const open = openFilter === col;
  const hasFilter =
    filterKind &&
    ((filterKind === "text" && !!filterValue) ||
      (filterKind === "multi" &&
        Array.isArray(filterValue) &&
        filterValue.length > 0) ||
      ((filterKind === "range" || filterKind === "daterange") &&
        filterValue != null &&
        ((filterValue as RangeFilter).min ||
          (filterValue as RangeFilter).max)));

  return (
    <th
      className={cn(
        "bg-muted border-b border-border",
        numeric ? "text-right" : "text-left",
        className,
      )}
    >
      <div className="relative inline-flex items-center gap-1 px-4 py-3.5">
        <button
          onClick={() => onSort(col)}
          className={cn(
            "inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap",
            "transition-colors duration-[120ms]",
            isActive
              ? "text-primary"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {label}
          <span className="inline-flex flex-col text-[9px] leading-[1]">
            <span
              className={
                isActive && sortDir === "asc" ? "opacity-100" : "opacity-40"
              }
            >
              ▲
            </span>
            <span
              className={
                isActive && sortDir === "desc" ? "opacity-100" : "opacity-40"
              }
            >
              ▼
            </span>
          </span>
        </button>

        {filterKind && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              setOpenFilter(open ? null : col);
            }}
            aria-label={`Filtrar ${label}`}
            className={cn(
              "w-5 h-5 rounded inline-flex items-center justify-center cursor-pointer",
              "transition-colors duration-[120ms]",
              hasFilter
                ? "text-accent bg-accent-100"
                : "text-muted-foreground hover:bg-border hover:text-foreground",
            )}
          >
            <Icon name="filter" size={13} strokeWidth={1.8} />
          </button>
        )}

        {open && (
          <FilterPopover
            colLabel={label}
            kind={filterKind!}
            options={filterOpts}
            value={filterValue}
            onChange={(v) => onFilterChange(col, v)}
            onClose={() => setOpenFilter(null)}
          />
        )}
      </div>
    </th>
  );
}

// ── AnimalForm ─────────────────────────────────────────────────────────────
type AnimalDraft = {
  id: string;
  nombre: string;
  tipo: string;
  raza: string;
  nacimiento: string;
  peso: string;
  salud: string;
  ubicacion: string;
  purchase_price: string;
};

interface AnimalFormProps {
  title: string;
  sub: string;
  initial?: Animal;
  onCancel: () => void;
  onSave: (a: Animal) => void;
  ubicaciones?: string[];
  razas?: string[];
}

function AnimalForm({
  title,
  sub,
  initial,
  onCancel,
  onSave,
  ubicaciones = [],
  razas = [],
}: AnimalFormProps) {
  const [d, setD] = useState<AnimalDraft>(() =>
    initial
      ? { ...initial, peso: String(initial.peso), purchase_price: String(initial.purchase_price ?? '') }
      : {
          id: "",
          nombre: "",
          tipo: "Porcino",
          raza: "",
          nacimiento: "",
          peso: "",
          salud: "Saludable",
          ubicacion: "",
          purchase_price: "",
        },
  );
  const initialRef = useRef(d)
  const set = (k: keyof AnimalDraft, v: string) =>
    setD((prev) => ({ ...prev, [k]: v }));
  const valid = d.id.trim() && d.nombre.trim() && d.tipo && d.raza.trim();
  const isDirty = JSON.stringify(d) !== JSON.stringify(initialRef.current)

  const fieldCls =
    "w-full h-[38px] px-3 border border-border rounded-md text-sm text-foreground bg-card transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring";
  const labelCls = "text-xs font-semibold text-muted-foreground";

  const field = (lbl: string, children: React.ReactNode) => (
    <div className="flex flex-col gap-1.5">
      <label className={labelCls}>{lbl}</label>
      {children}
    </div>
  );

  const enumSelect = (key: keyof AnimalDraft, opts: string[]) => (
    <div className="relative">
      <select
        value={d[key]}
        onChange={(e) => set(key, e.target.value)}
        className={cn(fieldCls, "appearance-none pr-8 cursor-pointer")}
      >
        {opts.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
        <Icon name="chevron-down" size={14} />
      </span>
    </div>
  );

  return (
    <>
      <div className="px-6 py-5 border-b border-border shrink-0">
        <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">
          {title}
        </h2>
        <p className="text-sm text-muted-foreground">{sub}</p>
      </div>

      <div className="px-6 py-5 overflow-y-auto flex-1">
        <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
          {field(
            "ID",
            <input
              className={fieldCls}
              placeholder="POR-009"
              value={d.id}
              onChange={(e) => set("id", e.target.value.toUpperCase())}
            />,
          )}
          {field(
            "Nombre",
            <input
              className={fieldCls}
              placeholder="Ej. Gordo"
              value={d.nombre}
              onChange={(e) => set("nombre", e.target.value)}
            />,
          )}
          {field("Tipo", enumSelect("tipo", TIPOS))}
          {field(
            "Raza",
            <>
              <input
                list="razas-opts"
                className={fieldCls}
                placeholder="Ej. Duroc"
                value={d.raza}
                onChange={(e) => set("raza", e.target.value)}
              />
              <datalist id="razas-opts">
                {razas.map((r) => <option key={r} value={r} />)}
              </datalist>
            </>,
          )}
          {field(
            "Fecha de nacimiento",
            <input
              className={fieldCls}
              type="date"
              max={TODAY}
              value={d.nacimiento}
              onChange={(e) => set("nacimiento", e.target.value)}
            />,
          )}
          {field(
            "Peso (kg)",
            <input
              className={fieldCls}
              type="number"
              min="0"
              placeholder="120"
              value={d.peso}
              onChange={(e) => set("peso", e.target.value)}
            />,
          )}
          {field("Salud", enumSelect("salud", SALUDES))}
          {field(
            "Ubicación",
            <>
              <input
                list="ubicaciones-opts"
                className={fieldCls}
                placeholder="Ej. Establo norte"
                value={d.ubicacion}
                onChange={(e) => set("ubicacion", e.target.value)}
              />
              <datalist id="ubicaciones-opts">
                {ubicaciones.map((u) => <option key={u} value={u} />)}
              </datalist>
            </>,
          )}
          {field(
            "Precio de adquisición (COP)",
            <input
              type="text"
              inputMode="numeric"
              className={fieldCls}
              placeholder="Ej. 2.500.000"
              value={d.purchase_price ? Number(d.purchase_price).toLocaleString('es-CO') : ''}
              onChange={(e) => set("purchase_price", e.target.value.replace(/\D/g, ''))}
            />,
          )}
        </div>
      </div>

      <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
        <Button variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button
          variant="primary"
          disabled={!valid || (!!initial && !isDirty)}
          onClick={() =>
            valid &&
            onSave({
              _uuid: initial?._uuid ?? "",
              ...d,
              tipo: d.tipo as Animal["tipo"],
              peso: Number(d.peso) || 0,
              salud: d.salud as Animal["salud"],
              purchase_price: d.purchase_price === '' ? null : Number(d.purchase_price),
            })
          }
        >
          Guardar
        </Button>
      </div>
    </>
  );
}

// ── ImportCSVModal ─────────────────────────────────────────────────────────
interface ParseResult {
  filename: string;
  valid: Animal[];
  invalid: Array<Animal & { _error: string; _line: number }>;
  errors: string[];
}

function ImportCSVModal({
  existingIds,
  onCancel,
  onImport,
}: {
  existingIds: string[];
  onCancel: () => void;
  onImport: (rows: Animal[]) => Promise<ImportResult>;
}) {
  const [stage, setStage] = useState<"drop" | "preview">("drop");
  const [parsed, setParsed] = useState<ParseResult | null>(null);
  const [drag, setDrag] = useState(false);
  const [importing, setImporting] = useState(false);
  const [backendErrors, setBackendErrors] = useState<{
    error_count: number;
    error_rows: number[];
    errors: ImportValidationError[];
  } | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const handleImport = async () => {
    if (!parsed || parsed.valid.length === 0) return;
    setImporting(true);
    try {
      const result = await onImport(parsed.valid);
      if (result.status === 'VALIDATION_FAILED') {
        setBackendErrors({
          error_count: result.error_count,
          error_rows: result.error_rows,
          errors: result.errors,
        });
      }
    } finally {
      setImporting(false);
    }
  };

  const downloadErrorCSV = () => {
    if (!backendErrors) return;
    const rows: string[] = ['Fila,Campo,Razón'];
    backendErrors.errors.forEach((e) => {
      Object.entries(e.fields).forEach(([field, msgs]) => {
        rows.push(`${e.row},"${field}","${msgs.join('; ').replace(/"/g, '""')}"`);
      });
    });
    triggerDownload(
      `animales-errores-${new Date().toISOString().slice(0, 10)}.csv`,
      rows.join('\n'),
    );
  };

  const handleFile = (file: File) => {
    setBackendErrors(null);
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      const rows = parseCSV(text);
      if (rows.length < 2) {
        setParsed({
          filename: file.name,
          valid: [],
          invalid: [],
          errors: ["El archivo está vacío o sin datos."],
        });
        setStage("preview");
        return;
      }
      const hdr = rows[0].map((h) => h.trim().toLowerCase());
      const idx = (n: string) => hdr.indexOf(n.toLowerCase());
      const cId = idx("id"),
        cNom = idx("nombre"),
        cTip = idx("tipo");
      const cRaz = idx("raza"),
        cNac = idx("nacimiento"),
        cPes = idx("peso");
      const cSal = idx("salud"),
        cUbi = idx("ubicacion"),
        cPriceAdq = idx("precio_adq");
      const errors: string[] = [];
      if (cId < 0) errors.push("Falta columna 'ID'.");
      if (cNom < 0) errors.push("Falta columna 'Nombre'.");
      if (cTip < 0) errors.push("Falta columna 'Tipo'.");
      const normalize = (s: string) => s.replace(/_/g, " ").trim();
      const seen: Set<string> = new Set(existingIds);
      const valid: Animal[] = [];
      const invalid: Array<Animal & { _error: string; _line: number }> = [];
      rows.slice(1).forEach((r, i) => {
        const id = (r[cId] || "").trim();
        const nombre = (r[cNom] || "").trim();
        const tipo = normalize(r[cTip] || "");
        const salud = normalize(cSal >= 0 ? (r[cSal] || "Saludable") : "Saludable") as Animal["salud"];
        const ubicacion = normalize(cUbi >= 0 ? (r[cUbi] || "") : "");
        const priceRaw = cPriceAdq >= 0 ? String(r[cPriceAdq] || "").trim() : "";
        const purchase_price = priceRaw !== "" ? (Number(priceRaw.replace(/[^\d.-]/g, "")) || null) : null;
        const row: Animal = {
          _uuid: "",
          id,
          nombre,
          tipo: tipo as Animal["tipo"],
          raza: cRaz >= 0 ? (r[cRaz] || "").trim() : "",
          nacimiento: cNac >= 0 ? (r[cNac] || "").trim() : "",
          peso:
            cPes >= 0
              ? Number(String(r[cPes] || "").replace(/[^\d.-]/g, "")) || 0
              : 0,
          salud,
          ubicacion,
          purchase_price,
        };
        const rowErrors: string[] = [];
        if (!id || !nombre || !tipo) {
          rowErrors.push("Faltan campos requeridos");
        } else {
          if (seen.has(id)) rowErrors.push("ID duplicado");
          if (!TIPOS.includes(tipo)) rowErrors.push(`Tipo inválido: "${tipo}"`);
          if (!SALUDES.includes(salud)) rowErrors.push(`Salud inválida: "${salud}"`);
        }
        if (rowErrors.length > 0) {
          invalid.push({ ...row, _error: rowErrors.join("; "), _line: i + 2 });
        } else {
          seen.add(id);
          valid.push(row);
        }
      });
      setParsed({ filename: file.name, valid, invalid, errors });
      setStage("preview");
    };
    reader.readAsText(file);
  };

  const template =
    CSV_COLS.join(",") +
    "\nBOV-001,Lola,Bovino,Holstein,2024-03-21,445,Saludable,Establo norte,2500000";

  return (
    <div
      className="bg-card rounded-xl shadow-xl w-full max-w-2xl max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden animate-tc-fade-up"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="px-6 py-5 border-b border-border shrink-0">
        <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">
          Importar animales desde CSV
        </h2>
        <p className="text-sm text-muted-foreground">
          Columnas requeridas: {CSV_COLS.join(", ")}.{" "}
          <button
            onClick={() => triggerDownload("plantilla_animales.csv", template)}
            className="text-accent font-semibold hover:underline cursor-pointer"
          >
            Descargar plantilla
          </button>
        </p>
      </div>
      <div className="px-6 pt-4 pb-0 shrink-0">
        <details className="group">
          <summary className="cursor-pointer text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors duration-[120ms] list-none flex items-center gap-1.5">
            <span className="group-open:rotate-90 transition-transform duration-[120ms] inline-block">▶</span>
            Ver especificaciones de columnas
          </summary>
          <div className="mt-2 mb-1 bg-muted border border-border rounded-md px-3.5 py-3 text-xs space-y-1 text-muted-foreground">
            <p><span className="font-semibold text-foreground">ID</span> — texto único (ej: BOV-001)</p>
            <p><span className="font-semibold text-foreground">Nombre</span> — texto, sin caracteres especiales</p>
            <p><span className="font-semibold text-foreground">Tipo</span> — {TIPOS.join(", ")}</p>
            <p><span className="font-semibold text-foreground">Raza</span> — texto libre</p>
            <p><span className="font-semibold text-foreground">Nacimiento</span> — formato YYYY-MM-DD (ej: 2024-03-21)</p>
            <p><span className="font-semibold text-foreground">Peso</span> — número decimal en kg (ej: 445.50)</p>
            <p><span className="font-semibold text-foreground">Salud</span> — {SALUDES.join(", ")} (guiones bajos aceptados: En_tratamiento)</p>
            <p><span className="font-semibold text-foreground">Ubicacion</span> — texto libre (ej: Establo norte, Porqueriza)</p>
            <p><span className="font-semibold text-foreground">Precio_adq</span> — número entero COP, opcional (ej: 5000000)</p>
          </div>
        </details>
      </div>

      <div className="px-6 py-5 overflow-y-auto flex-1">
        {stage === "drop" && (
          <div
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              const f = e.dataTransfer.files?.[0];
              if (f) handleFile(f);
            }}
            className={cn(
              "border-[1.5px] border-dashed rounded-md py-10 px-5 text-center cursor-pointer",
              "transition-[border-color,background-color] duration-[120ms]",
              drag
                ? "border-primary bg-primary-50"
                : "border-border bg-muted hover:border-primary hover:bg-primary-50",
            )}
          >
            <Icon
              name="upload"
              size={28}
              className="mx-auto mb-2 text-muted-foreground"
            />
            <p className="font-semibold text-sm mb-0.5">Arrastra tu CSV aquí</p>
            <p className="text-xs text-muted-foreground">
              o{" "}
              <span className="text-accent font-semibold">
                selecciona un archivo
              </span>{" "}
              desde tu equipo
            </p>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
              }}
            />
          </div>
        )}

        {stage === "preview" && parsed && (
          <>
            {/* ── Backend validation errors ────────────────────────────── */}
            {backendErrors ? (
              <>
                <div className="bg-destructive-50 border border-destructive-200 rounded-md px-3.5 py-3 mb-3.5">
                  <p className="text-sm font-semibold text-destructive-700 mb-0.5">
                    ❌ El archivo contiene {backendErrors.error_count} {backendErrors.error_count === 1 ? 'error' : 'errores'}
                  </p>
                  <p className="text-xs text-destructive-600">
                    Filas afectadas: <span className="font-mono">{backendErrors.error_rows.join(', ')}</span>
                  </p>
                </div>
                <p className="text-xs font-semibold text-foreground mb-2">Errores encontrados:</p>
                <div className="border border-border rounded-md overflow-hidden overflow-x-auto max-h-64">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-muted border-b border-border">
                        <th className="text-left px-2.5 py-2 text-muted-foreground font-semibold whitespace-nowrap">Fila</th>
                        <th className="text-left px-2.5 py-2 text-muted-foreground font-semibold whitespace-nowrap">Campo</th>
                        <th className="text-left px-2.5 py-2 text-muted-foreground font-semibold">Razón del error</th>
                      </tr>
                    </thead>
                    <tbody>
                      {backendErrors.errors.flatMap((e) =>
                        Object.entries(e.fields).map(([field, msgs], fi) => (
                          <tr key={`${e.row}-${field}-${fi}`} className="border-b border-border last:border-0 bg-destructive-50">
                            <td className="px-2.5 py-1.5 tabular-nums text-destructive-700 font-semibold">{e.row}</td>
                            <td className="px-2.5 py-1.5 font-mono text-destructive-700">{field}</td>
                            <td className="px-2.5 py-1.5 text-destructive-900">{msgs.join('; ')}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <>
                {/* ── Client-side parse summary ─────────────────────────── */}
                <div className="bg-accent-50 border border-accent-100 rounded-md px-3.5 py-3 text-xs text-accent-700 mb-3.5">
                  Archivo:{" "}
                  <strong className="text-accent-600">{parsed.filename}</strong> ·{" "}
                  <strong className="text-accent-600">{parsed.valid.length}</strong>{" "}
                  filas listas ·{" "}
                  <strong className="text-accent-600">{parsed.invalid.length}</strong>{" "}
                  con errores
                  {parsed.errors.map((err, i) => (
                    <div key={i} className="mt-1 text-destructive-900">⚠ {err}</div>
                  ))}
                </div>
                <div className="border border-border rounded-md overflow-hidden overflow-x-auto max-h-72 overflow-y-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-muted border-b border-border">
                        <th className="text-left px-2.5 py-2 text-muted-foreground font-semibold whitespace-nowrap">#</th>
                        <th className="text-left px-2.5 py-2 text-muted-foreground font-semibold whitespace-nowrap">Estado</th>
                        {CSV_COLS.map((h) => (
                          <th key={h} className="text-left px-2.5 py-2 text-muted-foreground font-semibold whitespace-nowrap">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        ...parsed.valid.map((r) => ({ ...r, _ok: true, _error: "", _line: 0 })),
                        ...parsed.invalid.map((r) => ({ ...r, _ok: false })),
                      ]
                        .slice(0, 50)
                        .map((r, i) => (
                          <tr
                            key={i}
                            className={cn(
                              "border-b border-border last:border-0",
                              !r._ok && "bg-destructive-100 text-destructive-900",
                            )}
                          >
                            <td className="px-2.5 py-1.5">{r._line || i + 2}</td>
                            <td className="px-2.5 py-1.5 whitespace-nowrap">{r._ok ? "✓ OK" : `✗ ${r._error}`}</td>
                            <td className="px-2.5 py-1.5 font-mono">{r.id}</td>
                            <td className="px-2.5 py-1.5">{r.nombre}</td>
                            <td className="px-2.5 py-1.5">{r.tipo}</td>
                            <td className="px-2.5 py-1.5">{r.raza}</td>
                            <td className="px-2.5 py-1.5">{r.nacimiento}</td>
                            <td className="px-2.5 py-1.5">{r.peso}</td>
                            <td className="px-2.5 py-1.5">{r.salud}</td>
                            <td className="px-2.5 py-1.5">{r.ubicacion}</td>
                            <td className="px-2.5 py-1.5 tabular-nums">{r.purchase_price ?? '—'}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}
      </div>

      <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
        {backendErrors && (
          <Button variant="secondary" iconLeft={<Icon name="download" size={14} />} onClick={downloadErrorCSV}>
            Descargar CSV de errores
          </Button>
        )}
        <Button variant="secondary" onClick={onCancel}>
          {backendErrors ? 'Cerrar' : 'Cancelar'}
        </Button>
        {stage === "preview" && parsed && parsed.valid.length > 0 && (
          <Button
            variant="primary"
            disabled={!!backendErrors || importing}
            title={backendErrors ? 'Corrige los errores para continuar' : undefined}
            onClick={handleImport}
          >
            {importing ? 'Importando…' : `Importar ${parsed.valid.length} ${parsed.valid.length === 1 ? 'fila' : 'filas'}`}
          </Button>
        )}
      </div>
    </div>
  );
}

// ── AnimalCard — mobile view ───────────────────────────────────────────────
function AnimalCard({
  r,
  onEdit,
  onDelete,
  canWrite,
  canDelete,
}: {
  r: Animal;
  onEdit: () => void;
  onDelete: () => void;
  canWrite?: boolean;
  canDelete?: boolean;
}) {
  const hasActions = canWrite || canDelete
  return (
    <div className="bg-card border border-border rounded-lg p-4">
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="min-w-0">
          <p className="font-semibold text-foreground truncate">{r.nombre}</p>
          <p className="text-xs text-muted-foreground">
            {r.tipo}{r.raza ? ` · ${r.raza}` : ''}
          </p>
        </div>
        <HealthBadge value={r.salud} />
      </div>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-muted-foreground mt-1.5">
        <span className="font-mono">{r.id}</span>
        <span>·</span>
        <span>{r.ubicacion}</span>
        {r.nacimiento && (
          <>
            <span>·</span>
            <span>{fmtDate(r.nacimiento)}</span>
          </>
        )}
        <span>·</span>
        <span>{r.peso} kg</span>
        {r.purchase_price != null && (
          <>
            <span>·</span>
            <span>Adq: {fmtCOP(r.purchase_price)}</span>
          </>
        )}
      </div>
      {hasActions && <div className="flex gap-2 mt-3 pt-3 border-t border-border">
        {canWrite && (
          <button
            onClick={onEdit}
            className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-foreground bg-muted rounded-md hover:bg-border transition-colors duration-[120ms] cursor-pointer"
          >
            <Icon name="pencil" size={13} />
            Editar
          </button>
        )}
        {canDelete && (
          <button
            onClick={onDelete}
            className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-destructive bg-destructive-100 rounded-md hover:bg-destructive-200 transition-colors duration-[120ms] cursor-pointer"
          >
            <Icon name="trash-2" size={13} />
            Eliminar
          </button>
        )}
      </div>}
    </div>
  );
}

const fmtCOP = (v?: number | null) =>
  v != null ? `$${Number(v).toLocaleString('es-CO')}` : '—';

// ── AnimalesContent ────────────────────────────────────────────────────────
function AnimalesContent() {
  const { canWrite, canDelete, canExport } = useRole();
  const { isBlocked } = useTrialGuard();
  const [blockModal, setBlockModal] = useState(false);
  const guard = (action: () => void) => { if (isBlocked) { setBlockModal(true); return } action() }
  const hasActions = canWrite || canDelete;
  const {
    animals: data,
    loading,
    error: fetchError,
    create,
    update,
    remove,
    refetch,
  } = useAnimales();
  const [searchParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [colFilters, setCols] = useState<Record<string, ColFilterVal>>({});
  const [debouncedFilters, setDebouncedFilters] = useState<Record<string, ColFilterVal>>({});
  const [openFilter, setOpenFilt] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [newMonthFilter, setNewMonthFilter] = useState(false);
  const [modal, setModal] = useState<ModalState | null>(null);
  const ubicaciones = useMemo(
    () => [...new Set(data.map((r) => r.ubicacion).filter(Boolean))].sort(),
    [data],
  );
  const razas = useMemo(
    () => [...new Set(data.map((r) => r.raza).filter(Boolean))].sort(),
    [data],
  );
  const [toast, setToast] = useState<{
    text: string;
    kind: "ok" | "error";
  } | null>(null);

  useEffect(() => {
    if (searchParams.get('exclude_dead') === 'true') setCols(prev => ({ ...prev, salud: ['Saludable'] }))
    if (searchParams.get('new_month') === 'true') setNewMonthFilter(true)
  }, [])

  useEffect(() => { setPage(1) }, [query, colFilters])

  useEffect(() => {
    const RANGE_COLS = new Set(["peso", "purchase_price"]);
    const hasRange = Object.keys(colFilters).some(k => RANGE_COLS.has(k));
    if (!hasRange) { setDebouncedFilters(colFilters); return; }
    const t = setTimeout(() => setDebouncedFilters(colFilters), 400);
    return () => clearTimeout(t);
  }, [colFilters]);

  const showToast = (text: string, kind: "ok" | "error" = "ok") => {
    setToast({ text, kind });
    setTimeout(() => setToast(null), 2400);
  };

  const setColFilter = (col: string, val: ColFilterVal) =>
    setCols((f) => ({ ...f, [col]: val }));
  const hasActiveFilter =
    query.trim() !== '' ||
    newMonthFilter ||
    Object.values(colFilters).some((v) => {
      if (!v) return false;
      if (Array.isArray(v)) return v.length > 0;
      if (typeof v === 'object') return (v as RangeFilter).min !== '' || (v as RangeFilter).max !== '';
      return String(v) !== '';
    });

  const clearAll = () => {
    setCols({});
    setDebouncedFilters({});
    setQuery("");
    setNewMonthFilter(false);
  };

  const filtered = useMemo(() => {
    let rows = data;
    const q = query.trim().toLowerCase();
    if (q)
      rows = rows.filter((r) =>
        [
          r.id,
          r.nombre,
          r.tipo,
          r.raza,
          r.salud,
          r.ubicacion,
          fmtDate(r.nacimiento),
          `${r.peso} kg`,
        ].some((v) => v.toLowerCase().includes(q)),
      );
    const effectiveFilters = { ...colFilters };
    for (const rangeCol of ["peso", "purchase_price"]) {
      if (rangeCol in debouncedFilters) effectiveFilters[rangeCol] = debouncedFilters[rangeCol];
    }
    Object.entries(effectiveFilters).forEach(([col, val]) => {
      if (!val || (Array.isArray(val) && !val.length)) return;
      if (["id", "nombre"].includes(col)) {
        const v = String(val).toLowerCase();
        rows = rows.filter((r) =>
          String(r[col as keyof Animal])
            .toLowerCase()
            .includes(v),
        );
      } else if (col === "nacimiento") {
        const rf = val as RangeFilter;
        if (rf.min && rf.max && rf.min > rf.max) return;
        if (rf.min) rows = rows.filter((r) => !r.nacimiento || r.nacimiento >= rf.min);
        if (rf.max) rows = rows.filter((r) => !r.nacimiento || r.nacimiento <= rf.max);
      } else if (col === "ubicacion") {
        const v = String(val).toLowerCase();
        if (v) rows = rows.filter((r) => r.ubicacion.toLowerCase().includes(v));
      } else if (["tipo", "salud", "raza"].includes(col)) {
        if (Array.isArray(val) && val.length)
          rows = rows.filter((r) =>
            val.includes(String(r[col as keyof Animal])),
          );
      } else if (col === "peso" || col === "purchase_price") {
        const rf = val as RangeFilter;
        const lo = rf.min !== "" ? Number(rf.min) : -Infinity;
        const hi = rf.max !== "" ? Number(rf.max) : Infinity;
        if (lo > hi) return;
        rows = rows.filter((r) => {
          const v = col === "peso" ? r.peso : (r.purchase_price ?? 0);
          return v >= lo && v <= hi;
        });
      }
    });
    if (newMonthFilter) {
      const now = new Date()
      rows = rows.filter(r => {
        const d = new Date(r.created_at ?? '')
        return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()
      })
    }
    if (sortKey) {
      rows = [...rows].sort((a, b) => {
        const av =
          ["peso", "purchase_price"].includes(sortKey)
            ? Number(a[sortKey as keyof Animal] ?? 0)
            : String(a[sortKey as keyof Animal] ?? "").toLowerCase();
        const bv =
          ["peso", "purchase_price"].includes(sortKey)
            ? Number(b[sortKey as keyof Animal] ?? 0)
            : String(b[sortKey as keyof Animal] ?? "").toLowerCase();
        if (av < bv) return sortDir === "asc" ? -1 : 1;
        if (av > bv) return sortDir === "asc" ? 1 : -1;
        return 0;
      });
    }
    return rows;
  }, [data, query, colFilters, debouncedFilters, sortKey, sortDir, newMonthFilter]);

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize)

  const onSort = (key: string) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir("asc");
    }
  };


  const filterSummary = useMemo(() => {
    const parts: string[] = [];
    if (query) parts.push(`"${query}"`);
    const fmtRange = (rf: RangeFilter, unit = "") =>
      rf.min && rf.max ? `${rf.min} – ${rf.max}${unit}` : rf.min ? `desde ${rf.min}${unit}` : `hasta ${rf.max}${unit}`;
    for (const [col, val] of Object.entries(colFilters)) {
      if (!val || (Array.isArray(val) && !val.length)) continue;
      if (col === "tipo") parts.push(`Tipo: ${(val as string[]).join(", ")}`);
      else if (col === "salud") parts.push(`Salud: ${(val as string[]).join(", ")}`);
      else if (col === "ubicacion") parts.push(`Ubicación: "${val}"`);
      else if (col === "raza") parts.push(`Raza: ${(val as string[]).join(", ")}`);
      else if (col === "id") parts.push(`ID: "${val}"`);
      else if (col === "nombre") parts.push(`Nombre: "${val}"`);
      else if (col === "peso") { const rf = val as RangeFilter; if (rf.min || rf.max) parts.push(`Peso: ${fmtRange(rf, " kg")}`); }
      else if (col === "purchase_price") { const rf = val as RangeFilter; if (rf.min || rf.max) parts.push(`Precio adq.: ${fmtRange(rf)}`); }
      else if (col === "nacimiento") { const rf = val as RangeFilter; if (rf.min || rf.max) parts.push(`Nacimiento: ${fmtRange(rf)}`); }
    }
    return parts;
  }, [query, colFilters]);

  const thProps = {
    sortKey,
    sortDir,
    onSort,
    onFilterChange: setColFilter,
    openFilter,
    setOpenFilter: setOpenFilt,
  };

  if (loading)
    return (
      <div className="p-6 text-sm text-muted-foreground">
        Cargando animales…
      </div>
    );
  if (fetchError)
    return (
      <div className="p-6 text-sm text-destructive">
        Error al cargar: {fetchError}
      </div>
    );

  return (
    <div className="p-4 lg:p-6 flex flex-col gap-4 lg:gap-6 flex-1 min-h-0">
      {/* Filter popover backdrop */}
      {openFilter && (
        <div className="fixed inset-0 z-30" onClick={() => setOpenFilt(null)} />
      )}

      {/* ── Page header ─────────────────────────────────────────────────── */}
      <div>
        <h1 className="text-2xl font-bold text-foreground tracking-tight">
          Animales
        </h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Registro y seguimiento del ganado de tu finca.
        </p>
      </div>

      {/* ── Search + actions ────────────────────────────────────────────── */}
      <div className="flex flex-col gap-2 min-[900px]:flex-row min-[900px]:items-center min-[900px]:justify-between w-full">
        <div className="flex-1 min-w-0 min-[900px]:min-w-[240px] min-[900px]:max-w-[600px]">
          <Input
            iconLeft={<Icon name="search" size={16} />}
            placeholder="Buscar nombre, ID o raza…"
            value={query}
            onChange={(e) => setQuery((e.target as HTMLInputElement).value)}
          />
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {canWrite && (
            <Button
              variant="secondary"
              size="md"
              iconLeft={<Icon name="upload" size={15} />}
              className="flex-1 sm:flex-none justify-center"
              onClick={() => guard(() => setModal({ kind: 'import' }))}
            >
              <span className="hidden sm:inline">Importar CSV</span>
            </Button>
          )}
          <Button
            variant="secondary"
            size="md"
            iconLeft={<Icon name="download" size={15} />}
            className="flex-1 sm:flex-none justify-center"
            disabled={filtered.length === 0}
            onClick={() => {
              if (isBlocked) { setBlockModal(true); return }
              if (!canExport) {
                showToast('Necesitás permiso del administrador para exportar datos.', 'error')
                return
              }
              triggerDownload(
                `animales_${new Date().toISOString().slice(0, 10)}.csv`,
                toCSV(filtered),
              );
              showToast(`Exportadas ${filtered.length} filas a CSV`);
            }}
          >
            <span className="hidden sm:inline">Exportar CSV</span>
          </Button>
          <Button
            variant="secondary"
            size="md"
            iconLeft={<Icon name="x" size={15} />}
            className="flex-1 sm:flex-none justify-center"
            disabled={!hasActiveFilter}
            onClick={clearAll}
          >
            <span className="hidden sm:inline">Limpiar filtros</span>
          </Button>
          {canWrite && (
            <Button
              variant="primary"
              size="md"
              iconLeft={<Icon name="plus" size={15} />}
              className="flex-1 sm:flex-none justify-center"
              onClick={() => guard(() => setModal({ kind: "new" }))}
            >
              <span className="hidden sm:inline">Nuevo animal</span>
            </Button>
          )}
        </div>
      </div>
      {/* ── Mobile card list (< lg) ──────────────────────────────────────── */}
      <div className="lg:hidden space-y-3">
        {filtered.length === 0 ? (
          <div className="py-16 text-center text-sm text-muted-foreground flex flex-col items-center gap-1.5">
            {data.length === 0 ? (
              <>
                <p className="text-base font-semibold text-foreground">Sin animales registrados</p>
                <p>Agrega tu primer animal para comenzar.</p>
                {canWrite && (
                  <Button variant="primary" size="md" iconLeft={<Icon name="plus" size={15} />} className="mt-2" onClick={() => guard(() => setModal({ kind: "new" }))}>
                    Nuevo animal
                  </Button>
                )}
              </>
            ) : (
              <>
                <p className="text-base font-semibold text-foreground">Sin resultados</p>
                {filterSummary.length > 0 && (
                  <p className="text-xs max-w-[260px]">{filterSummary.join(" · ")}</p>
                )}
                <Button variant="ghost" size="sm" className="mt-1" onClick={clearAll}>
                  Limpiar filtros
                </Button>
              </>
            )}
          </div>
        ) : (
          <>
            {paginated.map((r) => (
              <AnimalCard
                key={r.id}
                r={r}
                onEdit={() => guard(() => setModal({ kind: "edit", row: r }))}
                onDelete={() => guard(() => setModal({ kind: "delete", row: r }))}
                canWrite={canWrite}
                canDelete={canDelete}
              />
            ))}
            <p className="text-xs text-muted-foreground text-center pt-1">
              {filtered.length === data.length
                ? `${data.length} animales en total`
                : `Mostrando ${filtered.length} de ${data.length}`}
            </p>
          </>
        )}
      </div>

      {/* ── Desktop table (lg+) ─────────────────────────────────────────── */}
      <div className="hidden lg:flex lg:flex-col flex-1 min-h-0 bg-card border border-border rounded-lg shadow-xs overflow-hidden">
        {filtered.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-2 p-8 text-center text-sm text-muted-foreground">
            {data.length === 0 ? (
              <>
                <Icon name="rabbit" size={36} className="text-muted-foreground/40 mb-1" />
                <p className="text-base font-semibold text-foreground">Sin animales registrados</p>
                <p>Agrega tu primer animal para comenzar.</p>
                {canWrite && (
                  <Button variant="primary" size="md" iconLeft={<Icon name="plus" size={15} />} className="mt-2" onClick={() => guard(() => setModal({ kind: "new" }))}>
                    Nuevo animal
                  </Button>
                )}
              </>
            ) : (
              <>
                <Icon name="search-x" size={36} className="text-muted-foreground/40 mb-1" />
                <p className="text-base font-semibold text-foreground">Sin resultados</p>
                {filterSummary.length > 0 && (
                  <p className="text-xs max-w-sm leading-relaxed">{filterSummary.join(" · ")}</p>
                )}
                <Button variant="ghost" size="sm" className="mt-1" onClick={clearAll}>
                  Limpiar filtros
                </Button>
              </>
            )}
          </div>
        ) : (
        <div className="overflow-auto flex-1 min-h-0">
          <table className="w-full border-collapse text-sm">
            <thead className="sticky top-0 z-[35]">
              <tr>
                <ThSortable
                  col="id"
                  label="ID"
                  {...thProps}
                  filterKind="text"
                  filterValue={colFilters["id"] ?? null}
                />
                <ThSortable
                  col="nombre"
                  label="Nombre"
                  {...thProps}
                  filterKind="text"
                  filterValue={colFilters["nombre"] ?? null}
                />
                <ThSortable
                  col="tipo"
                  label="Tipo"
                  {...thProps}
                  filterKind="multi"
                  filterOpts={TIPOS}
                  filterValue={colFilters["tipo"] ?? null}
                />
                <ThSortable
                  col="raza"
                  label="Raza"
                  {...thProps}
                  filterKind="multi"
                  filterOpts={razas}
                  filterValue={colFilters["raza"] ?? null}
                />
                <ThSortable
                  col="nacimiento"
                  label="Nacimiento"
                  {...thProps}
                  filterKind="daterange"
                  filterValue={colFilters["nacimiento"] ?? null}
                  className="hidden lg:table-cell"
                />
                <ThSortable
                  col="peso"
                  label="Peso"
                  {...thProps}
                  filterKind="range"
                  filterValue={colFilters["peso"] ?? null}
                  numeric
                  className="hidden lg:table-cell"
                />
                <ThSortable
                  col="purchase_price"
                  label="Precio adq."
                  {...thProps}
                  filterKind="range"
                  filterValue={colFilters["purchase_price"] ?? null}
                  numeric
                  className="hidden lg:table-cell"
                />
                <ThSortable
                  col="salud"
                  label="Salud"
                  {...thProps}
                  filterKind="multi"
                  filterOpts={SALUDES}
                  filterValue={colFilters["salud"] ?? null}
                />
                <ThSortable
                  col="ubicacion"
                  label="Ubicación"
                  {...thProps}
                  filterKind="text"
                  filterValue={colFilters["ubicacion"] ?? null}
                  className="hidden lg:table-cell"
                />
                {hasActions && <th className="bg-muted border-b border-border text-right px-4 py-3.5 text-xs font-semibold text-muted-foreground whitespace-nowrap">
                  Acciones
                </th>}
              </tr>
            </thead>
            <tbody>
              {paginated.map((r) => (
                <tr
                  key={r.id}
                  className="border-b border-border last:border-0 hover:bg-muted/50 transition-colors duration-[120ms]"
                >
                  <td className="px-4 py-4 font-mono text-[12.5px] text-muted-foreground whitespace-nowrap">
                    {r.id}
                  </td>
                  <td className="px-4 py-4 font-semibold text-foreground">
                    {r.nombre}
                  </td>
                  <td className="px-4 py-3.5">
                    <span className="text-sm text-foreground capitalize">{r.tipo}</span>
                  </td>
                  <td className="px-4 py-3.5">
                    <span className="text-sm text-muted-foreground">{r.raza || '—'}</span>
                  </td>
                  <td className="hidden lg:table-cell px-4 py-4 text-sm whitespace-nowrap">
                    {fmtDate(r.nacimiento)}
                  </td>
                  <td className="hidden lg:table-cell px-4 py-4 text-sm text-right tabular-nums whitespace-nowrap">
                    {r.peso} kg
                  </td>
                  <td className="hidden lg:table-cell px-4 py-4 text-sm text-right tabular-nums text-muted-foreground whitespace-nowrap">
                    {fmtCOP(r.purchase_price)}
                  </td>
                  <td className="px-4 py-4">
                    <HealthBadge value={r.salud} />
                  </td>
                  <td className="hidden lg:table-cell px-4 py-4 text-sm">
                    {r.ubicacion}
                  </td>
                  {hasActions && <td className="px-4 py-4 text-right whitespace-nowrap">
                    {canWrite && (
                    <button
                      title={isBlocked ? 'Compra un plan para continuar' : 'Editar'}
                      onClick={() => guard(() => setModal({ kind: "edit", row: r }))}
                      className="w-[30px] h-[30px] rounded-md inline-flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-[120ms] cursor-pointer"
                    >
                      <Icon name="pencil" size={15} />
                    </button>
                    )}
                    {canDelete && (
                    <button
                      title={isBlocked ? 'Compra un plan para continuar' : 'Eliminar'}
                      onClick={() => guard(() => setModal({ kind: "delete", row: r }))}
                      className="w-[30px] h-[30px] rounded-md inline-flex items-center justify-center text-destructive hover:bg-destructive-100 hover:text-destructive-900 transition-colors duration-[120ms] cursor-pointer"
                    >
                      <Icon name="trash-2" size={15} />
                    </button>
                    )}
                  </td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        )}

        {/* Table footer */}
        {filtered.length > 0 && <Pagination
          total={filtered.length}
          pageSize={pageSize}
          page={page}
          onPage={setPage}
          onPageSize={setPageSize}
        />}
      </div>

      {/* ── Modals ──────────────────────────────────────────────────────── */}
      {modal && createPortal(
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-primary-900/40"
          onClick={() => setModal(null)}
        >
          {modal.kind === "import" && (
            <ImportCSVModal
              existingIds={data.map((r) => r.id)}
              onCancel={() => setModal(null)}
              onImport={async (rows) => {
                try {
                  const result = await importAnimales(rows)
                  if (result.status === 'VALIDATION_FAILED') return result
                  setModal(null)
                  refetch()
                  if (result.errors.length > 0) {
                    showToast(`${result.created} importados · ${result.errors.length} con error`, result.created > 0 ? 'ok' : 'error')
                  } else {
                    showToast(`${result.created} ${result.created === 1 ? 'animal importado' : 'animales importados'}`)
                  }
                  return result
                } catch (e) {
                  showToast(e instanceof Error ? e.message : 'Error al importar', 'error')
                  return { status: 'OK' as const, created: 0, errors: [], total: 0 }
                }
              }}
            />
          )}

          {modal.kind !== "import" && (
            <div
              className="bg-card rounded-xl shadow-xl w-full max-w-[560px] max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden animate-tc-fade-up"
              onClick={(e) => e.stopPropagation()}
            >
              {(modal.kind === "new" || modal.kind === "edit") && (
                <AnimalForm
                  title={
                    modal.kind === "new"
                      ? "Nuevo animal"
                      : `Editar ${modal.row.nombre}`
                  }
                  sub={
                    modal.kind === "new"
                      ? "Completa los datos del animal a registrar."
                      : "Modifica los campos y guarda los cambios."
                  }
                  initial={modal.kind === "edit" ? modal.row : undefined}
                  ubicaciones={ubicaciones}
                  razas={razas}
                  onCancel={() => setModal(null)}
                  onSave={async (row) => {
                    if (modal.kind === "new") {
                      try {
                        await create(row);
                        setModal(null);
                        showToast(`${row.nombre} agregado`);
                      } catch (e) {
                        showToast(
                          e instanceof Error ? e.message : String(e),
                          "error",
                        );
                      }
                    } else {
                      try {
                        await update(row);
                        setModal(null);
                        showToast(`${row.nombre} actualizado`);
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
                  <div className="px-6 py-5 border-b border-border shrink-0">
                    <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">
                      Eliminar animal
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      Esta acción no se puede deshacer.
                    </p>
                  </div>
                  <div className="px-6 py-5 flex-1">
                    <p className="text-sm">
                      ¿Seguro que quieres eliminar{" "}
                      <strong>{modal.row.nombre}</strong> ({modal.row.id}) del
                      registro?
                    </p>
                  </div>
                  <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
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
                          showToast(`${modal.row.nombre} eliminado`);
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
          )}
        </div>
      , document.body)}

      {blockModal && <TrialBlockModal onClose={() => setBlockModal(false)} />}

      {/* ── Toast ───────────────────────────────────────────────────────── */}
      {toast && (
        <div className="fixed right-4 bottom-4 sm:right-6 sm:bottom-6 z-[200] pointer-events-none">
          <div
            className={cn(
              "flex items-center gap-2.5 px-4 py-3 rounded-md shadow-lg text-sm text-white animate-tc-fade-up",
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

// ── Export ─────────────────────────────────────────────────────────────────
export function AnimalesPage() {
  return (
    <AppLayout activeNav="animales" fullHeight>
      <AnimalesContent />
    </AppLayout>
  );
}
