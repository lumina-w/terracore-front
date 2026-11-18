import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type OutboxEntry } from '@/lib/db'

export interface PendingActivity {
  id: string
  text: string
  module: string
  created_at: string
}

const NOUN: Record<OutboxEntry['model'], { module: string; noun: string }> = {
  animals: { module: 'Animales', noun: 'un animal' },
  supplies: { module: 'Insumos', noun: 'un insumo' },
  tools: { module: 'Herramientas', noun: 'una herramienta' },
  tool_maintenances: { module: 'Herramientas', noun: 'un mantenimiento' },
  production_batches: { module: 'Producción', noun: 'un lote' },
  vaccine_records: { module: 'Salud animal', noun: 'un registro de vacuna' },
  crops: { module: 'Cultivos', noun: 'un cultivo' },
  facilities: { module: 'Sedes', noun: 'una sede' },
  suppliers: { module: 'Finanzas', noun: 'un proveedor' },
  purchases: { module: 'Finanzas', noun: 'una compra' },
  losses: { module: 'Finanzas', noun: 'una pérdida' },
  workers: { module: 'Finanzas', noun: 'un trabajador' },
  sales: { module: 'Finanzas', noun: 'una venta' },
  expenses: { module: 'Finanzas', noun: 'un gasto' },
  work_logs: { module: 'Finanzas', noun: 'un registro de horas' },
  payments: { module: 'Finanzas', noun: 'un pago' },
  locations: { module: 'Sedes', noun: 'una ubicación' },
  batch_movements: { module: 'Producción', noun: 'una salida de lote' },
}

const VERB: Record<OutboxEntry['operation'], string> = {
  create: 'Creaste',
  update: 'Editaste',
  delete: 'Eliminaste',
}

function nameOf(payload: Record<string, unknown>): string {
  for (const key of ['name', 'vaccine_name', 'variety', 'code', 'invoice_number', 'description']) {
    const v = payload[key]
    if (typeof v === 'string' && v.trim()) return v.trim()
  }
  return ''
}

/**
 * What the user did on this device that the server has not heard yet: the
 * records waiting in the outbox and the deferred actions, newest first. The
 * panel lists them in "Actividad reciente" with a pending mark, because the
 * server's feed cannot know about them until they sync.
 */
export function usePendingActivity(): PendingActivity[] {
  const entries = useLiveQuery(() => db.outbox.toArray(), [], [] as OutboxEntry[])
  const actions = useLiveQuery(() => db.pending_actions.toArray(), [], [])

  return useMemo(() => {
    const out: PendingActivity[] = []
    for (const e of entries ?? []) {
      const meta = NOUN[e.model]
      if (!meta) continue
      const name = nameOf(e.payload)
      out.push({
        id: `outbox-${e.id}`,
        module: meta.module,
        text: `${VERB[e.operation]} ${meta.noun}${name ? ` (${name})` : ''}`,
        created_at: e.created_at,
      })
    }
    for (const a of actions ?? []) {
      out.push({
        id: `action-${a.id}`,
        module: a.module,
        text: a.label,
        created_at: a.created_at,
      })
    }
    return out.sort((x, y) => y.created_at.localeCompare(x.created_at))
  }, [entries, actions])
}
