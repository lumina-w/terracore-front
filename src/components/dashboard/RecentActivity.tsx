import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { fetchWithAuth } from "@/services/auth";
import type { AppNotification } from "@/hooks/useNotifications";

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
  const [items, setItems]   = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]   = useState(false);

  useEffect(() => {
    fetchWithAuth("/api/v1/notifications/?global=true")
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then((data) => {
        const all: AppNotification[] = Array.isArray(data)
          ? data
          : (Array.isArray(data?.notifications) ? data.notifications : []);
        setItems(all.slice(0, 5));
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <ul className="divide-y divide-border">
        {[...Array(5)].map((_, i) => <SkeletonRow key={i} />)}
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

  if (!items.length) {
    return (
      <div className="px-5 py-6 text-sm text-muted-foreground">
        Sin actividad reciente.
      </div>
    );
  }

  return (
    <ul className="divide-y divide-border">
      {items.map((n) => {
        return (
          <li key={n.id} className="flex items-start gap-3 px-5 py-2.5">
            <div className="w-7 h-7 rounded-md flex items-center justify-center shrink-0 mt-0.5 bg-muted">
              <Icon name="clock" size={13} strokeWidth={2} className="text-muted-foreground" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm text-foreground leading-snug">{n.message}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{relativeTime(n.created_at)}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
