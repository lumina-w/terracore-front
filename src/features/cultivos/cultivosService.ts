import type { Crop, CropDraft } from './types'
import { fetchWithAuth, fetchAllPages } from '@/services/auth'
import { withFacility } from '@/features/facilities/facilitiesService'
import { throwApiError } from '@/lib/apiError'

const BASE = '/api/v1/crops'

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

export interface CropImportValidationError {
  row: number
  fields: Record<string, string[]>
}

/**
 * Shape of `POST /crops/import/`, straight from `backend/crops/views.py`: a
 * 201 carries `{status: "SUCCESS", created, message}`, and a 400 carries
 * `{status: "VALIDATION_FAILED", total_rows, error_count, error_rows, errors,
 * message}` with per-row field errors — not the `{created, errors, total}`
 * shape this used to declare, which the backend never actually sends.
 */
export type CropImportResult =
  | { status: 'SUCCESS'; created: number; message: string }
  | {
      status: 'VALIDATION_FAILED'
      total_rows: number
      error_count: number
      error_rows: number[]
      errors: CropImportValidationError[]
      message: string
    }

/**
 * POST /crops/import/ — admin only, the backend answers 403 for anyone else.
 * A 400 with `VALIDATION_FAILED` is a normal result (per-row errors to show),
 * not an exception: only a genuine failure (403, 500, ...) throws.
 */
export async function importCrops(records: CropDraft[]): Promise<CropImportResult> {
  const res = await fetchWithAuth(`${BASE}/import/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ records }),
  })
  if (res.status === 400) {
    const data: unknown = await res
      .clone()
      .json()
      .catch(() => null)
    if (
      data &&
      typeof data === 'object' &&
      (data as { status?: unknown }).status === 'VALIDATION_FAILED'
    ) {
      return data as CropImportResult
    }
  }
  if (!res.ok) await throwApiError(res)
  return res.json()
}
