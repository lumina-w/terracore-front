import type { ColFilterVal, FilterKind, RangeFilter } from '@/components/shared/SortableTh'

export function emptyFilterValue(kind: FilterKind): ColFilterVal {
  if (kind === 'text' || kind === 'digits') return ''
  if (kind === 'list') return []
  return { min: '', max: '' }
}

export function hasFilterValue(kind: FilterKind | undefined, v: ColFilterVal | undefined): boolean {
  if (!kind || v == null) return false
  if (kind === 'list') return Array.isArray(v) && v.length > 0
  if (kind === 'number' || kind === 'date')
    return !!((v as RangeFilter).min || (v as RangeFilter).max)
  return String(v).trim() !== ''
}
