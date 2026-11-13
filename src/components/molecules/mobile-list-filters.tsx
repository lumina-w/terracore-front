import React from 'react'
import { Chip } from '@/components/ui/chip'
import { Icon } from '@/components/ui/icon'
import { Label } from '@/components/ui/label'
import { CustomSelect } from '@/components/shared/form-fields'

export type MobileFilterSelect = {
  id: string
  label: string
  /** The option currently picked; `allLabel` when no filter is on. */
  value: string
  allLabel: string
  options: readonly string[]
  /** Receives null when `allLabel` is picked. */
  onChange: (v: string | null) => void
}

export type MobileSort = {
  key: string
  label: string
  icon?: string
  asc: string
  desc: string
}

/**
 * The filters of every module list below `lg`: dropdowns in two columns (no
 * chip row that scrolls sideways on a phone), optional toggle chips, then one
 * chip per sortable field that cycles asc, desc and no order. The dropdown
 * menus fade in and out through `lib/motion.ts`.
 */
export function MobileListFilters({
  selects,
  toggles,
  sorts,
  sortKey,
  sortDir,
  onSort,
}: {
  selects: MobileFilterSelect[]
  toggles?: React.ReactNode
  sorts: MobileSort[]
  sortKey: string | null
  sortDir: 'asc' | 'desc'
  onSort: (key: string) => void
}) {
  return (
    <div className="lg:hidden flex flex-col gap-2">
      {selects.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          {selects.map((s) => (
            <div key={s.id} className="flex flex-col gap-1 min-w-0">
              <Label htmlFor={s.id} className="mb-0 text-xs">
                {s.label}
              </Label>
              <CustomSelect
                id={s.id}
                value={s.value}
                options={[s.allLabel, ...s.options]}
                onChange={(v) => s.onChange(v === s.allLabel ? null : v)}
                className="max-md:h-12 max-md:rounded-xl max-md:text-base max-md:px-3.5"
              />
            </div>
          ))}
        </div>
      )}
      {toggles && <div className="flex flex-wrap gap-1.5">{toggles}</div>}
      {sorts.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-2 items-center">
          {sorts.map((s, i) => (
            <div key={s.key} className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-muted-foreground">
                {i === 0 ? `Ordenar por ${s.label.toLowerCase()}:` : `${s.label}:`}
              </span>
              <Chip active={sortKey === s.key} className="max-md:h-9" onClick={() => onSort(s.key)}>
                <Icon name={s.icon ?? 'arrow-up-down'} size={12} />
                {sortKey === s.key ? (sortDir === 'asc' ? s.asc : s.desc) : 'Sin orden'}
              </Chip>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
