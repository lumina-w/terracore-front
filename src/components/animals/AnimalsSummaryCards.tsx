import { useState, useEffect } from "react";
import { cn } from "@/lib/utils";
import { Icon } from "@/components/ui/icon";
import type { BackendVaccineRecord, VacunaRecord } from "@/features/salud-animal/types";
import { fromBackend } from "@/features/salud-animal/saludService";
import { fetchWithAuth } from "@/services/auth";

const TIPOS = ["bovino","porcino","ovino","caprino","equino","avicola","otro"] as const;
const TIPOS_LABEL: Record<string, string> = {
  bovino: "Bovino", porcino: "Porcino", ovino: "Ovino",
  caprino: "Caprino", equino: "Equino", avicola: "Avícola", otro: "Otro",
};
const SALUDES = ["sano","enfermo","en_tratamiento","cuarentena","fallecido"] as const;
const SALUD_LABEL: Record<string, string> = {
  sano: "Saludable", enfermo: "Enfermo", en_tratamiento: "En tratamiento",
  cuarentena: "Cuarentena", fallecido: "Fallecido",
};

interface StatsResponse {
  total: number;
  by_type: Record<string, number>;
  by_health: Record<string, number>;
}

function daysUntil(iso: string): number {
  const d = new Date(iso + "T12:00:00");
  const now = new Date();
  now.setHours(12, 0, 0, 0);
  return Math.round((d.getTime() - now.getTime()) / 86400000);
}

function Chip({ label, value, valueColor, bg }: {
  label: string; value: React.ReactNode; valueColor?: string; bg?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border border-black/10", bg ?? "bg-white/50")}>
      <span className="text-foreground/60">{label}</span>
      <span className={cn("font-semibold tabular-nums text-foreground", valueColor)}>{value}</span>
    </span>
  );
}

function SummaryCard({ headline, description, bg, border, headlineColor, descColor, dividerColor, open, children }: {
  headline: React.ReactNode; description: string;
  bg: string; border: string; headlineColor: string; descColor: string; dividerColor: string;
  open: boolean; children: React.ReactNode;
}) {
  return (
    <div className={cn("rounded-lg border px-4 py-3.5", bg, border)}>
      <p className={cn("text-3xl font-bold leading-none tabular-nums", headlineColor)}>{headline}</p>
      <p className={cn("text-sm font-semibold mt-1", descColor)}>{description}</p>
      <div className={cn("grid transition-[grid-template-rows] duration-200 ease-in-out", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
        <div className="overflow-hidden">
          <div className={cn("pt-2.5 mt-2.5 border-t flex flex-wrap gap-1.5", dividerColor)}>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

function SkeletonCard({ bg, border, rowCls }: { bg: string; border: string; rowCls: string }) {
  return (
    <div className={cn("rounded-lg border px-4 py-3.5 flex flex-col gap-2.5 animate-pulse", bg, border)}>
      <div>
        <div className={cn("h-8 w-10 rounded mb-1.5", rowCls)} />
        <div className={cn("h-3.5 w-28 rounded", rowCls)} />
      </div>
      <div className="pt-2.5 border-t border-black/10 flex flex-wrap gap-1.5">
        {[1, 2, 3, 4].map(i => <div key={i} className={cn("h-5 w-16 rounded-full", rowCls)} />)}
      </div>
    </div>
  );
}

export interface AnimalsSummaryCardsProps {
  totalAnimals?: number;
  animalsLoading: boolean;
  refreshTrigger?: number;
  filterQuery?: string;
}

export function AnimalsSummaryCards({ totalAnimals, animalsLoading, refreshTrigger, filterQuery }: AnimalsSummaryCardsProps) {
  const [open, setOpen] = useState(true);
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [vaccines, setVaccines] = useState<VacunaRecord[]>([]);
  const [vacLoading, setVacLoading] = useState(true);

  useEffect(() => {
    setStatsLoading(true);
    const params = new URLSearchParams(filterQuery ?? "");
    params.delete("page");
    params.delete("page_size");
    params.delete("ordering");
    fetchWithAuth(`/api/v1/animales/stats/?${params.toString()}`)
      .then(r => r.ok ? r.json() : null)
      .then((d: StatsResponse | null) => setStats(d))
      .catch(() => setStats(null))
      .finally(() => setStatsLoading(false));
  }, [refreshTrigger, filterQuery]);

  useEffect(() => {
    setVacLoading(true);
    fetchWithAuth("/api/v1/salud/registros-vacunacion/")
      .then(async res => {
        if (!res.ok) throw new Error(String(res.status));
        const data = await res.json();
        const raw: BackendVaccineRecord[] = data.results ?? data;
        setVaccines(raw.map(fromBackend));
      })
      .catch(() => setVaccines([]))
      .finally(() => setVacLoading(false));
  }, [refreshTrigger]);

  const total = totalAnimals ?? stats?.total ?? 0;
  const isLoading = animalsLoading || statsLoading;

  const upcoming = vaccines.filter(v => { const d = daysUntil(v.proxima); return d >= 0 && d <= 30; });
  const critical  = vaccines.filter(v => { const d = daysUntil(v.proxima); return d >= 0 && d < 5; });

  return (
    <div className="flex flex-col gap-2">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setOpen(o => !o)}
          className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors duration-120ms cursor-pointer"
        >
          {open ? "Colapsar resumen" : "Ver resumen"}
          <Icon name="chevron-down" size={13} className={cn("transition-transform duration-200", open && "rotate-180")} />
        </button>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: Por tipo */}
        {isLoading ? (
          <SkeletonCard bg="bg-success-100" border="border-success-300" rowCls="bg-success-300/50" />
        ) : (
          <SummaryCard
            headline={total}
            description="Total de animales"
            bg="bg-success-100" border="border-success-300"
            headlineColor="text-success-foreground" descColor="text-success-foreground"
            dividerColor="border-success-300" open={open}
          >
            {total === 0 ? (
              <span className="text-xs italic text-foreground/50">No hay animales registrados</span>
            ) : (
              TIPOS.filter(t => (stats?.by_type[t] ?? 0) > 0).map(t => (
                <Chip key={t} label={TIPOS_LABEL[t]} value={stats!.by_type[t]} />
              ))
            )}
          </SummaryCard>
        )}

        {/* Card 2: Por salud */}
        {isLoading ? (
          <SkeletonCard bg="bg-blue-100" border="border-blue-300" rowCls="bg-blue-300/50" />
        ) : (
          <SummaryCard
            headline={total}
            description="Por estado de salud"
            bg="bg-blue-100" border="border-blue-300"
            headlineColor="text-blue-700" descColor="text-blue-700"
            dividerColor="border-blue-300" open={open}
          >
            {total === 0 ? (
              <span className="text-xs italic text-foreground/50">No hay animales registrados</span>
            ) : (
              SALUDES.filter(s => (stats?.by_health[s] ?? 0) > 0).map(s => (
                <Chip key={s} label={SALUD_LABEL[s]} value={stats!.by_health[s]} />
              ))
            )}
          </SummaryCard>
        )}

        {/* Card 3: Vacunas */}
        {vacLoading ? (
          <SkeletonCard bg="bg-orange-100" border="border-orange-300" rowCls="bg-orange-300/50" />
        ) : (
          <SummaryCard
            headline={upcoming.length}
            description="Próximos a refuerzo (30 días)"
            bg="bg-orange-100" border="border-orange-300"
            headlineColor="text-orange-700" descColor="text-orange-700"
            dividerColor="border-orange-300" open={open}
          >
            {vaccines.length === 0 ? (
              <span className="text-xs italic text-foreground/50">No hay vacunas registradas</span>
            ) : upcoming.length === 0 ? (
              <span className="text-xs italic text-foreground/50">Sin refuerzos próximos</span>
            ) : (
              <>
                <Chip label="Próximos 30 días" value={upcoming.length} />
                <Chip label="Críticos <5 días" value={critical.length} valueColor={critical.length > 0 ? "text-red-600" : undefined} />
              </>
            )}
          </SummaryCard>
        )}
      </div>
    </div>
  );
}
