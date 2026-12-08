import type { ColFilterVal, RangeFilter } from '@/components/shared/SortableTh'
import {
  CLOSE_REASON_LABEL,
  CLOSE_REASONS,
  CROP_TYPE_LABEL,
  CROP_TYPES,
  cropDisplayName,
  type Crop,
} from '@/features/cultivos/types'

export const TYPE_OPTIONS = CROP_TYPES.map((t) => CROP_TYPE_LABEL[t])
/** How the cycle stands, as the Ciclo column and its filter name it. */
export const OPEN_CYCLE_LABEL = 'En curso'
export const cycleLabel = (c: Pick<Crop, 'close_reason'>) =>
  c.close_reason ? CLOSE_REASON_LABEL[c.close_reason] : OPEN_CYCLE_LABEL
export const CLOSED_CYCLE_OPTIONS = CLOSE_REASONS.map((r) => CLOSE_REASON_LABEL[r])

export interface CropViewState {
  query: string
  /** Per-column filters of the table header, keyed like the sort keys. */
  filters: Record<string, ColFilterVal>
  sortKey: string | null
  sortDir: 'asc' | 'desc'
}

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')

const isRange = (v: ColFilterVal): v is RangeFilter =>
  v != null && typeof v === 'object' && !Array.isArray(v)

/** True when a header filter or the search box narrows the list. */
export function hasActiveFilter(state: CropViewState): boolean {
  return (
    state.query.trim() !== '' ||
    state.sortKey !== null ||
    Object.values(state.filters).some((v) => {
      if (!v) return false
      if (Array.isArray(v)) return v.length > 0
      if (isRange(v)) return v.min !== '' || v.max !== ''
      return String(v) !== ''
    })
  )
}

const SORTERS: Record<string, (a: Crop, b: Crop) => number> = {
  code: (a, b) => a.code.localeCompare(b.code, 'es', { numeric: true }),
  name: (a, b) => cropDisplayName(a).localeCompare(cropDisplayName(b), 'es'),
  type: (a, b) => CROP_TYPE_LABEL[a.type].localeCompare(CROP_TYPE_LABEL[b.type], 'es'),
  variety: (a, b) => a.variety.localeCompare(b.variety, 'es'),
  planting_date: (a, b) => a.planting_date.localeCompare(b.planting_date),
  area: (a, b) => Number(a.area_hectares) - Number(b.area_hectares),
  status: (a, b) => cycleLabel(a).localeCompare(cycleLabel(b), 'es'),
  closed_at: (a, b) => (a.closed_at ?? '').localeCompare(b.closed_at ?? ''),
  location: (a, b) => a.location.localeCompare(b.location, 'es'),
}

/**
 * Applies what the page shows on top of the full list: the search box, the
 * per-column filters and the sort. Everything runs on rows already in hand, so
 * it works the same offline (the list is the last saved answer of the API).
 */
export function viewCrops(crops: Crop[], state: CropViewState): Crop[] {
  const q = fold(state.query.trim())
  const f = state.filters
  const text = (key: string) => (typeof f[key] === 'string' ? fold(f[key] as string) : '')
  const list = (key: string) => (Array.isArray(f[key]) ? (f[key] as string[]) : [])
  const range = (key: string) => (isRange(f[key] ?? null) ? (f[key] as RangeFilter) : null)

  const code = text('code')
  const name = text('name')
  const locations = list('location')
  const variety = text('variety')
  const types = list('type')
  const statuses = list('status')
  const area = range('area')
  const date = range('planting_date')
  const closedAt = range('closed_at')

  const out = crops.filter((c) => {
    if (q) {
      const haystack = fold(
        `${c.code} ${c.name} ${c.variety} ${CROP_TYPE_LABEL[c.type]} ${c.location} ${c.note}`,
      )
      if (!haystack.includes(q)) return false
    }
    if (code && !fold(c.code).includes(code)) return false
    if (name && !fold(cropDisplayName(c)).includes(name)) return false
    if (variety && !fold(c.variety).includes(variety)) return false
    if (locations.length > 0 && !locations.includes(c.location)) return false
    if (types.length > 0 && !types.includes(CROP_TYPE_LABEL[c.type])) return false
    if (statuses.length > 0 && !statuses.includes(cycleLabel(c))) return false
    const ha = Number(c.area_hectares)
    if (area?.min && ha < Number(area.min)) return false
    if (area?.max && ha > Number(area.max)) return false
    if (date?.min && c.planting_date < date.min) return false
    if (date?.max && c.planting_date > date.max) return false
    if (closedAt?.min && (!c.closed_at || c.closed_at < closedAt.min)) return false
    if (closedAt?.max && (!c.closed_at || c.closed_at > closedAt.max)) return false
    return true
  })

  const sorter = state.sortKey ? SORTERS[state.sortKey] : undefined
  if (!sorter) return out
  const dir = state.sortDir === 'desc' ? -1 : 1
  return [...out].sort((a, b) => dir * sorter(a, b))
}

/** Next free code for a type: `CER-001`, `CER-002`... after the highest one in use. */
export function nextCropCode(prefix: string, existing: Pick<Crop, 'code'>[]): string {
  const re = new RegExp(`^${prefix}-(\\d+)$`, 'i')
  const max = existing.reduce((m, c) => {
    const match = c.code.match(re)
    return match ? Math.max(m, parseInt(match[1], 10)) : m
  }, 0)
  return `${prefix}-${String(max + 1).padStart(3, '0')}`
}
