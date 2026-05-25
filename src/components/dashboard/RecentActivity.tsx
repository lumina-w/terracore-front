import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { Icon } from "@/components/ui/icon";
import { fetchWithAuth } from "@/services/auth";

interface ActivityItem {
  id: string | number;
  timestamp: string;
  type: string;
  description: string;
}

interface MappedActivity {
  icon: string;
  color: string;
  bg: string;
  desc: string;
  time: string;
}

function getIconByType(type: string): { icon: string; color: string; bg: string } {
  switch (type) {
    case "animal_created":
      return { icon: "plus-circle", color: "text-accent", bg: "bg-accent-50" };
    case "animal_updated":
      return { icon: "edit", color: "text-info-foreground", bg: "bg-info-100" };
    case "supply_created":
      return { icon: "package", color: "text-info-foreground", bg: "bg-info-100" };
    case "vaccine_created":
      return { icon: "syringe", color: "text-success-foreground", bg: "bg-success-100" };
    default:
      return { icon: "clock", color: "text-muted-foreground", bg: "bg-muted" };
  }
}

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return "Ahora mismo";
  if (min < 60) return `Hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `Hace ${h}h`;
  const d = Math.floor(h / 24);
  return `Hace ${d}d`;
}

function SkeletonRow() {
  return (
    <li className="flex items-start gap-3 px-5 py-2.5">
      <div className="w-7 h-7 rounded-md bg-muted animate-pulse shrink-0 mt-0.5" />
      <div className="flex-1 space-y-1.5 py-0.5">
        <div className="h-3 bg-muted animate-pulse rounded w-4/5" />
        <div className="h-2.5 bg-muted animate-pulse rounded w-1/3" />
      </div>
    </li>
  );
}

export function RecentActivity() {
  const [activities, setActivities] = useState<MappedActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetchWithAuth("/api/v1/notifications/recent/")
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then((data) => {
        const items: ActivityItem[] = data.results ?? (Array.isArray(data) ? data : []);
        setActivities(
          items.map((a) => {
            const { icon, color, bg } = getIconByType(a.type);
            return {
              icon,
              color,
              bg,
              desc: a.description,
              time: relativeTime(a.timestamp),
            };
          })
        );
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <ul className="divide-y divide-border">
        <SkeletonRow />
        <SkeletonRow />
        <SkeletonRow />
      </ul>
    );
  }

  if (error) {
    return (
      <div className="px-5 py-6 text-sm text-destructive-900">
        Error al cargar actividad.
      </div>
    );
  }

  if (!activities.length) {
    return (
      <div className="px-5 py-6 text-sm text-muted-foreground">
        Sin actividad reciente.
      </div>
    );
  }

  return (
    <ul className="divide-y divide-border">
      {activities.map((a, i) => (
        <li key={i} className="flex items-start gap-3 px-5 py-2.5">
          <div
            className={cn(
              "w-7 h-7 rounded-md flex items-center justify-center shrink-0 mt-0.5",
              a.bg,
            )}
          >
            <Icon name={a.icon} size={13} strokeWidth={2} className={a.color} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm text-foreground leading-snug">{a.desc}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{a.time}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
