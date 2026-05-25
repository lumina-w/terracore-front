import { useEffect, useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { fetchWithAuth } from "@/services/auth";

interface BarEntry {
  category: string;
  quantity: number;
}

function SkeletonChart() {
  return (
    <div className="px-4 py-4 flex items-end gap-2" style={{ height: 260 }}>
      {[80, 120, 60, 140, 90, 110].map((h, i) => (
        <div
          key={i}
          className="flex-1 bg-muted animate-pulse rounded-t"
          style={{ height: h }}
        />
      ))}
    </div>
  );
}

export function SuppliesBarChart() {
  const [data, setData] = useState<BarEntry[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetchWithAuth("/api/v1/inventory/supplies/stats/")
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then((json) => {
        const formatted: BarEntry[] = (json.categories as string[]).map(
          (cat: string, idx: number) => ({
            category: cat,
            quantity: (json.data as number[])[idx],
          })
        );
        setData(formatted);
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <SkeletonChart />;

  if (error) {
    return (
      <div className="px-5 py-6 text-sm text-destructive-900">
        Error al cargar datos de insumos.
      </div>
    );
  }

  if (!data || !data.length) {
    return (
      <div className="px-5 py-6 text-sm text-muted-foreground">
        Sin datos de inventario.
      </div>
    );
  }

  return (
    <div className="px-4 py-4" style={{ height: 260 }}>
      <ResponsiveContainer width="100%" height={228}>
        <BarChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E5E7E1" vertical={false} />
          <XAxis
            dataKey="category"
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
            formatter={(v) => [`${v as number} unidades`, "Cantidad"]}
          />
          <Bar dataKey="quantity" fill="#D97706" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
