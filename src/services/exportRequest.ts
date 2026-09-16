import { fetchWithAuth } from './auth'

export async function requestExport(module: string, rowCount: number): Promise<{ id: string }> {
  const r = await fetchWithAuth('/api/v1/exports/request/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ module, row_count: rowCount }),
  })
  if (!r.ok) throw new Error('Error al enviar solicitud')
  return r.json()
}

export async function approveExport(id: string): Promise<void> {
  const r = await fetchWithAuth(`/api/v1/exports/${id}/approve/`, { method: 'PATCH' })
  if (!r.ok) throw new Error('Error al aprobar')
}

export async function rejectExport(id: string): Promise<void> {
  const r = await fetchWithAuth(`/api/v1/exports/${id}/reject/`, { method: 'PATCH' })
  if (!r.ok) throw new Error('Error al rechazar')
}

export async function checkExportApproval(
  module: string,
): Promise<{ approved: boolean; id: string | null }> {
  try {
    const r = await fetchWithAuth(`/api/v1/exports/check/?module=${module}`)
    if (!r.ok) return { approved: false, id: null }
    return r.json()
  } catch {
    return { approved: false, id: null }
  }
}

export async function consumeExportApproval(id: string): Promise<void> {
  try {
    await fetchWithAuth(`/api/v1/exports/${id}/consume/`, { method: 'POST' })
  } catch {
    /* best-effort consume, ignore failures */
  }
}
