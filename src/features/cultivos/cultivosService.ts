import { assertRowsHaveFacility } from '@/lib/facilityGuard'
import type { CropImportRow } from '@/features/cultivos/cultivosCsv'
import {
  CLOSE_REASONS,
  LEGACY_CROP_TYPES,
  LOSS_CAUSES,
  STATUS_BY_REASON,
  isCropType,
  type CloseReason,
  type Crop,
  type CropClosure,
  type CropStatus,
  type CropType,
  type LossCause,
  type PartialLoss,
} from '@/features/cultivos/types'
import { fetchWithAuth } from '@/services/auth'
import { throwApiError } from '@/lib/apiError'
import {
  isNetworkError,
  isOffline,
  offlineImportMessage,
  queueImportedRows,
} from '@/lib/offlineImport'

const BASE = '/api/v1/crops'

/**
 * `GET /crops/` filters supported by `backend/crops/services.py`
 * (`get_filtered_crops`): `search` (matches `code`, `name`, `variety`,
 * `location` and `note`),
 * `type`, `status`, `closed`, `planting_date_min/max`, `area_min/max` and `ordering`.
 * The page only exposes `search`/`type`/`status` today, so only those are
 * sent; add the rest here if the UI ever grows those controls.
 */
export interface CropListFilters {
  search?: string
  type?: CropType | 'all'
  status?: CropStatus | 'all'
  /** `false`: open cycles only; `true`: closed ones only; absent: both (`?closed=`). */
  closed?: boolean
}

/**
 * Applies the list filters to rows already in hand, the same way
 * `get_filtered_crops` does on the server: `search` matches code, name,
 * variety, location and note (case-insensitive), `type` and `status` match exactly.
 */
export function filterCropsLocally(crops: Crop[], filters: CropListFilters = {}): Crop[] {
  const search = filters.search?.trim().toLowerCase()
  return crops.filter((c) => {
    if (filters.type && filters.type !== 'all' && c.type !== filters.type) return false
    if (filters.status && filters.status !== 'all' && c.status !== filters.status) return false
    if (filters.closed !== undefined && (c.close_reason != null) !== filters.closed) return false
    if (search) {
      const haystack = `${c.code} ${c.name} ${c.variety} ${c.location} ${c.note}`.toLowerCase()
      if (!haystack.includes(search)) return false
    }
    return true
  })
}

/**
 * A crop as Dexie and `/sync/` carry it (the REST field names, plus the sync
 * bookkeeping) turned into the shape the screen uses. `area_hectares` is kept
 * as the string the server sends: it is parsed where it is used, never rounded
 * on its way back.
 */
export function cropFromRow(row: Record<string, unknown>): Crop {
  const rawType = String(row.type ?? 'otro')
  // A row cached before the categories still carries `platano`, `cafe`...
  const legacy = LEGACY_CROP_TYPES[rawType]
  return {
    id: String(row.id),
    code: String(row.code ?? ''),
    type: legacy ? legacy.type : isCropType(rawType) ? rawType : 'otro',
    name: String(row.name ?? '') || (legacy?.name ?? ''),
    variety: String(row.variety ?? ''),
    area_hectares: row.area_hectares == null ? '0' : String(row.area_hectares),
    planting_date: String(row.planting_date ?? ''),
    planting_cost: row.planting_cost == null ? null : String(row.planting_cost),
    maintenance_cost: row.maintenance_cost == null ? null : String(row.maintenance_cost),
    status: (row.status ?? 'activo') as Crop['status'],
    close_reason: (CLOSE_REASONS as readonly unknown[]).includes(row.close_reason)
      ? (row.close_reason as CloseReason)
      : null,
    closed_at: typeof row.closed_at === 'string' && row.closed_at ? row.closed_at : null,
    loss_cause: (LOSS_CAUSES as readonly unknown[]).includes(row.loss_cause)
      ? (row.loss_cause as LossCause)
      : '',
    close_note: String(row.close_note ?? ''),
    partial_losses: partialLossesFromRow(row.partial_losses),
    location: String(row.location ?? ''),
    facility: (row.facility as string | null | undefined) ?? null,
    note: String(row.note ?? ''),
    // A crop saved offline has no server `created_at` yet: it sorts by when it was saved.
    created_at:
      typeof row.created_at === 'string'
        ? row.created_at
        : typeof row.updated_at === 'string'
          ? row.updated_at
          : undefined,
    _dirty: row._dirty === true ? true : undefined,
  }
}

/** The fields the server accepts for a crop (what `POST/PATCH /crops/` and `/sync/` read). */
export function cropToPayload(draft: CropImportRow): Record<string, unknown> {
  // An empty cost is left out: the backend rejects an explicit null/'' on a field
  // that already has a value, and a create without it is refused by the form.
  const costs: Record<string, unknown> = {}
  if (draft.planting_cost != null && draft.planting_cost !== '')
    costs.planting_cost = draft.planting_cost
  if (draft.maintenance_cost != null && draft.maintenance_cost !== '')
    costs.maintenance_cost = draft.maintenance_cost
  return {
    ...costs,
    code: draft.code,
    type: draft.type,
    name: draft.name,
    variety: draft.variety,
    area_hectares: draft.area_hectares,
    planting_date: draft.planting_date,
    location: draft.location,
    facility: draft.facility,
    note: draft.note,
    // An imported or edited cycle keeps how it stood: closed, open, and its partial losses.
    ...(draft.close_reason
      ? {
          close_reason: draft.close_reason,
          closed_at: draft.closed_at,
          loss_cause: draft.loss_cause ?? '',
          close_note: draft.close_note ?? '',
          status: STATUS_BY_REASON[draft.close_reason],
        }
      : draft.close_reason === null
        ? {
            close_reason: null,
            closed_at: null,
            loss_cause: '',
            close_note: '',
            status: draft.status ?? 'activo',
          }
        : draft.status
          ? { status: draft.status }
          : {}),
    ...(draft.partial_losses?.length ? { partial_losses: draft.partial_losses } : {}),
  }
}

function partialLossesFromRow(value: unknown): PartialLoss[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    .map((x) => ({
      date: String(x.date ?? ''),
      area_hectares: String(x.area_hectares ?? '0'),
      cause: (LOSS_CAUSES as readonly unknown[]).includes(x.cause)
        ? (x.cause as LossCause)
        : 'otra',
      note: String(x.note ?? ''),
    }))
}

/**
 * The update that closes a cycle. `status` is read-only on the server (it derives it
 * from the reason); it travels anyway so the row in Dexie shows the closed state
 * while the update waits in the outbox.
 */
export function closurePayload(c: CropClosure): Record<string, unknown> {
  return {
    close_reason: c.reason,
    closed_at: c.closedAt,
    loss_cause: c.reason === 'perdida_total' ? c.lossCause : '',
    close_note: c.note.trim(),
    status: STATUS_BY_REASON[c.reason],
  }
}

/** Reopening: `close_reason: null` makes the server clear the other three. */
export function reopenPayload(): Record<string, unknown> {
  return { close_reason: null, closed_at: null, loss_cause: '', close_note: '', status: 'activo' }
}

/** The whole list of partial losses, the way the server stores it. */
export function partialLossesPayload(losses: PartialLoss[]): Record<string, unknown> {
  return {
    partial_losses: losses.map((l) => ({
      date: l.date,
      area_hectares: Number(l.area_hectares).toFixed(2),
      cause: l.cause,
      note: l.note.trim(),
    })),
  }
}

export interface CropImportValidationError {
  row: number
  fields: Record<string, string[]>
}

/**
 * Shape of `POST /crops/import/`, straight from `backend/crops/views.py`: a
 * 201 carries `{status: "SUCCESS", created, message}`, and a 400 carries
 * `{status: "VALIDATION_FAILED", total_rows, error_count, error_rows, errors,
 * message}` with per-row field errors: not the `{created, errors, total}`
 * shape this used to declare, which the backend never actually sends.
 */
export type CropImportResult =
  | { status: 'SUCCESS'; created: number; message: string; activity_logged?: boolean }
  | {
      status: 'VALIDATION_FAILED'
      total_rows: number
      error_count: number
      error_rows: number[]
      errors: CropImportValidationError[]
      message: string
    }

/**
 * POST /crops/import/: admin only, the backend answers 403 for anyone else.
 * A 400 with `VALIDATION_FAILED` is a normal result (per-row errors to show),
 * not an exception: only a genuine failure (403, 500, ...) throws.
 */
export async function importCrops(records: CropImportRow[]): Promise<CropImportResult> {
  // Offline the rows were already validated by the CSV parser of the page:
  // they are saved like manual creations and `/sync/` checks them again later.
  // A facility is mandatory: refused before any request or outbox entry.
  assertRowsHaveFacility(records)
  if (isOffline()) return importOffline(records)
  let res: Response
  try {
    res = await fetchWithAuth(`${BASE}/import/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ records }),
    })
  } catch (e) {
    if (!isNetworkError(e)) throw e
    return importOffline(records)
  }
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

async function importOffline(records: CropImportRow[]): Promise<CropImportResult> {
  await queueImportedRows('crops', records.map(cropToPayload))
  return {
    status: 'SUCCESS',
    created: records.length,
    message: offlineImportMessage(records.length, 'cultivo', 'cultivos'),
    // The `/sync/` push groups the rows into one activity entry.
    activity_logged: true,
  }
}
