import type { Crop, CropDraft } from './types'
import { fetchWithAuth, fetchAllPages } from '@/services/auth'
import { withFacility } from '@/features/facilities/facilitiesService'

const BASE = '/api/v1/crops'

async function throwApiError(response: Response): Promise<never> {
  let message = String(response.status)
  try {
    const body = await response.json()
    if (typeof body === 'object' && body !== null) {
      const first = Object.values(body)[0]
      message = Array.isArray(first) ? first[0] : String(first)
    }
  } catch {
    /* fall back to the status code */
  }
  throw new Error(message)
}

/**
 * Crops are read straight from the API, not from Dexie: `backend/sync/views.py`
 * does not carry the model, so a local table would never be filled or drained.
 * That is also why `withFacility` applies here and not the local
 * `scopedToFacility` the offline lists use.
 */
export async function getCrops(facilityId: string | null = null): Promise<Crop[]> {
  return fetchAllPages<Crop>(withFacility(`${BASE}/`, facilityId))
}

export async function createCrop(draft: CropDraft): Promise<Crop> {
  const res = await fetchWithAuth(`${BASE}/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(draft),
  })
  if (!res.ok) await throwApiError(res)
  return res.json()
}

export async function updateCrop(id: string, draft: CropDraft): Promise<Crop> {
  const res = await fetchWithAuth(`${BASE}/${id}/`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(draft),
  })
  if (!res.ok) await throwApiError(res)
  return res.json()
}

export async function deleteCrop(id: string): Promise<void> {
  const res = await fetchWithAuth(`${BASE}/${id}/`, { method: 'DELETE' })
  if (!res.ok) await throwApiError(res)
}

export interface CropImportResult {
  created: number
  errors: { row: number; detail: string }[]
  total: number
}

/** POST /crops/import/ — admin only, the backend answers 403 for anyone else. */
export async function importCrops(records: CropDraft[]): Promise<CropImportResult> {
  const res = await fetchWithAuth(`${BASE}/import/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ records }),
  })
  if (!res.ok) await throwApiError(res)
  return res.json()
}
