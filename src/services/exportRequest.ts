import { fetchWithAuth, getStoredToken } from '@/services/auth'
import { ownerFromToken } from '@/lib/localData'
import { isTempId, wasQueued } from '@/lib/pendingActions'
import { readStatusCache } from '@/lib/statusCache'
import { isProfessionalOrEnterprise } from '@/lib/plan'
import { decodeToken } from '@/hooks/useRole'

/**
 * A Profesional or Enterprise administrator exports without approval
 * (`needs_approval` in `backend/exports/services.py`). When the server cannot
 * be asked, this keeps them out of the request modal; the export then has no
 * server row to consume.
 */
function adminSelfApproves(): boolean {
  const plan = readStatusCache<{ plan?: string }>()?.plan
  return decodeToken().role === 'admin' && isProfessionalOrEnterprise(plan)
}

/**
 * What `requestExport` answers. `queued` is true when there was no connection:
 * the request was saved and goes to the administrator when the connection
 * returns.
 */
export async function requestExport(
  module: string,
  rowCount: number,
): Promise<{ id: string; queued: boolean }> {
  const r = await fetchWithAuth('/api/v1/exports/request/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ module, row_count: rowCount }),
  })
  if (!r.ok) throw new Error('Error al enviar solicitud')
  const body = (await r.json()) as { id: string }
  return { id: body.id, queued: wasQueued(r) || isTempId(body.id) }
}

export async function approveExport(id: string): Promise<void> {
  const r = await fetchWithAuth(`/api/v1/exports/${id}/approve/`, { method: 'PATCH' })
  if (!r.ok) throw new Error('Error al aprobar')
}

export async function rejectExport(id: string): Promise<void> {
  const r = await fetchWithAuth(`/api/v1/exports/${id}/reject/`, { method: 'PATCH' })
  if (!r.ok) throw new Error('Error al rechazar')
}

/**
 * The last approval the server reported for a module, kept per user on this
 * device. An export needs an approval the administrator gives online; if one is
 * already in hand, the CSV (built from the data on this device) can still be
 * downloaded offline, and the consumption of the approval is sent when the
 * connection returns.
 */
const approvalKey = (module: string): string | null => {
  const owner = ownerFromToken(getStoredToken())
  return owner ? `tc_export_approval:${owner}:${module}` : null
}

function rememberApproval(module: string, id: string | null): void {
  const key = approvalKey(module)
  if (!key) return
  try {
    if (id) localStorage.setItem(key, id)
    else localStorage.removeItem(key)
  } catch {
    /* storage blocked: the check just asks the server each time */
  }
}

function rememberedApproval(module: string): string | null {
  const key = approvalKey(module)
  if (!key) return null
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export async function checkExportApproval(
  module: string,
): Promise<{ approved: boolean; id: string | null }> {
  try {
    const r = await fetchWithAuth(`/api/v1/exports/check/?module=${module}`)
    if (!r.ok)
      return adminSelfApproves() ? { approved: true, id: null } : { approved: false, id: null }
    const body = (await r.json()) as { approved: boolean; id: string | null }
    rememberApproval(module, body.approved ? body.id : null)
    return body
  } catch {
    // No connection: an approval seen earlier still counts.
    const id = rememberedApproval(module)
    if (id) return { approved: true, id }
    return { approved: adminSelfApproves(), id: null }
  }
}

export async function consumeExportApproval(id: string): Promise<void> {
  // Used up on this device right away; the server hears about it when it can.
  for (const module of ['animales', 'cultivos', 'insumos', 'herramientas', 'produccion', 'salud']) {
    if (rememberedApproval(module) === id) rememberApproval(module, null)
  }
  try {
    await fetchWithAuth(`/api/v1/exports/${id}/consume/`, { method: 'POST' })
  } catch {
    /* best-effort consume, ignore failures */
  }
}
