import { useLiveQuery } from 'dexie-react-hooks'
import { LockedFeature } from '@/components/shared/LockedFeature'
import { db } from '@/lib/db'
import type { LockedTabKey } from '@/features/finance/tabs'

/** What each Profesional tab does, said to a plan that does not have it. */
const COPY: Record<LockedTabKey, { title: string; description: string }> = {
  compras: {
    title: 'Compras es parte de Profesional',
    description:
      'Registra cada compra con su factura y su proveedor, y lleva la cuenta de lo que te falta por pagar.',
  },
  proveedores: {
    title: 'Proveedores es parte de Profesional',
    description:
      'Ten a tus proveedores en un solo lugar, con lo que les compraste y lo que les debes.',
  },
  rentabilidad: {
    title: 'Rentabilidad es parte de Profesional',
    description:
      'Mira cuánto ganó o perdió cada lote de producción, cada animal vendido y cada cultivo.',
  },
  perdidas: {
    title: 'Pérdidas es parte de Profesional',
    description:
      'Registra mortalidad, desperdicio, robo o daños por clima y mira cómo afectan tu resultado.',
  },
}

const live = <T extends { deleted_at?: string | null }>(rows: T[]) =>
  rows.filter((r) => !r.deleted_at)

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Lists "3 lotes, 5 animales y 2 cultivos", skipping the ones at 0. */
function joinCounts(parts: string[]): string {
  if (parts.length <= 1) return parts.join('')
  return `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`
}

/**
 * A line built from what the tenant already has on the device, so the tab says
 * what it would show them. `null` when there is nothing to count yet.
 */
async function teaserFor(tab: LockedTabKey): Promise<string | null> {
  if (tab === 'compras') {
    const supplies = live(await db.supplies.toArray()).length
    if (!supplies) return null
    return `Tienes ${plural(supplies, 'insumo', 'insumos')} en tu inventario: con Compras sabes cuánto pagaste por cada uno y a quién.`
  }
  if (tab === 'proveedores') {
    const names = new Set(
      live(await db.supplies.toArray())
        .map((s) =>
          String(s.supplier ?? '')
            .trim()
            .toLowerCase(),
        )
        .filter(Boolean),
    )
    if (!names.size) return null
    return `Tus insumos mencionan ${plural(names.size, 'proveedor', 'proveedores')}: con Profesional los ves juntos, con sus compras y saldos.`
  }
  if (tab === 'rentabilidad') {
    const [batches, animals, crops] = await Promise.all([
      db.production_batches.toArray(),
      db.animals.toArray(),
      db.crops.toArray(),
    ])
    const sold = live(animals).filter((a) => a.exit_reason === 'venta').length
    const parts = [
      live(batches).length && plural(live(batches).length, 'lote', 'lotes'),
      sold && plural(sold, 'animal vendido', 'animales vendidos'),
      live(crops).length && plural(live(crops).length, 'cultivo', 'cultivos'),
    ].filter((p): p is string => Boolean(p))
    if (!parts.length) return null
    return `Tienes ${joinCounts(parts)}: con Profesional ves cuáles te dejan ganancia.`
  }
  const deaths = live(await db.animals.toArray()).filter((a) => a.exit_reason === 'muerte').length
  if (!deaths) return null
  return `Tienes ${plural(deaths, 'animal dado', 'animales dados')} de baja por muerte: con Profesional su valor entra en tu resultado.`
}

export function LockedFinanceTab({ tab }: { tab: LockedTabKey }) {
  const teaser = useLiveQuery(() => teaserFor(tab), [tab])
  const { title, description } = COPY[tab]
  return <LockedFeature title={title} description={description} teaser={teaser} />
}
