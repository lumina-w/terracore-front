import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type LocalToolMaintenance } from '@/lib/db'
import { fetchWithAuth } from '@/services/auth'
import { offlineMutation } from '@/lib/offlineMutation'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'

export interface ToolMaintenance {
  id: string
  tool: string
  date: string
  cost: number
  notes: string
  createdByName: string | null
  createdAt: string
  pending: boolean
}

export interface ToolMaintenanceDraft {
  date: string
  cost: number
  notes: string
}

const toRow = (m: LocalToolMaintenance): ToolMaintenance => ({
  id: m.id,
  tool: m.tool,
  date: m.date,
  cost: Number(m.cost) || 0,
  notes: m.notes ?? '',
  createdByName: (m.created_by_name as string | null | undefined) ?? null,
  createdAt: m.created_at ?? '',
  pending: !!m._dirty,
})

const refreshLocalTool = async (toolId: string) => {
  const live = (await db.tool_maintenances.where('tool').equals(toolId).toArray())
    .filter((m) => !m.deleted_at)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
  const latest = live[0]
  await db.tools.update(toolId, {
    last_maintenance: latest ? latest.date : null,
    maintenance_cost: latest ? latest.cost : null,
  })
}

/**
 * The maintenance history of one tool, newest first. The server moves the tool's
 * last maintenance and cost to the latest one; offline, the tool row on the
 * device is moved the same way so the list and the KPIs agree before the sync.
 */
export function useToolMaintenances(toolId: string) {
  const isOnline = useOnlineStatus()
  const raw = useLiveQuery(
    () =>
      db.tool_maintenances
        .where('tool')
        .equals(toolId)
        .filter((m) => !m.deleted_at)
        .toArray(),
    [toolId],
  )
  const maintenances = useMemo(
    () =>
      (raw ?? [])
        .map(toRow)
        .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)),
    [raw],
  )

  const create = async (draft: ToolMaintenanceDraft) => {
    const id = crypto.randomUUID()
    const payload = { tool: toolId, date: draft.date, cost: draft.cost, notes: draft.notes }
    await offlineMutation({
      model: 'tool_maintenances',
      operation: 'create',
      record_id: id,
      payload: { ...payload, id },
      apiCall: () =>
        fetchWithAuth('/api/v1/inventory/tool-maintenances/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
      isOnline,
    })
    await refreshLocalTool(toolId)
  }

  const remove = async (id: string) => {
    await offlineMutation({
      model: 'tool_maintenances',
      operation: 'delete',
      record_id: id,
      payload: { id, deleted_at: new Date().toISOString() },
      apiCall: () =>
        fetchWithAuth(`/api/v1/inventory/tool-maintenances/${id}/`, { method: 'DELETE' }),
      isOnline,
    })
    await refreshLocalTool(toolId)
  }

  return { maintenances, loading: raw === undefined, create, remove }
}

/**
 * Every live tool maintenance on the device, newest first, for the Mantenimientos
 * tab of Herramientas. The page scopes them to the tools currently in view.
 */
export function useAllToolMaintenances() {
  const isOnline = useOnlineStatus()
  const raw = useLiveQuery(() => db.tool_maintenances.filter((m) => !m.deleted_at).toArray(), [])
  const maintenances = useMemo(
    () =>
      (raw ?? [])
        .map(toRow)
        .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)),
    [raw],
  )

  const remove = async (id: string, toolId?: string) => {
    const row = toolId ? null : await db.tool_maintenances.get(id)
    const targetToolId = toolId ?? row?.tool
    await offlineMutation({
      model: 'tool_maintenances',
      operation: 'delete',
      record_id: id,
      payload: { id, deleted_at: new Date().toISOString() },
      apiCall: () =>
        fetchWithAuth(`/api/v1/inventory/tool-maintenances/${id}/`, { method: 'DELETE' }),
      isOnline,
    })
    if (targetToolId) await refreshLocalTool(targetToolId)
  }

  return { maintenances, loading: raw === undefined, remove }
}
