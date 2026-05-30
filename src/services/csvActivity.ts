import { fetchWithAuth } from './auth'

export async function logCsvActivity(
  action: 'exportacion' | 'importacion',
  module: string,
  rowCount = 0,
): Promise<void> {
  try {
    await fetchWithAuth('/api/v1/notificaciones/registrar-csv/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, module, row_count: rowCount }),
    })
  } catch { /* activity logging is non-critical, ignore failures */ }
}
