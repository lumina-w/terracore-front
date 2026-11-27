import { CustomSelect } from '@/components/shared/form-fields'
import { Icon } from '@/components/ui/icon'
import { IconButton } from '@/components/ui/icon-button'

/**
 * The "Ordenar" control of a card grid (Usuarios, Sedes), which has no sortable
 * headers: the field to sort by and a button that flips the direction.
 */
export function SortControl({
  options,
  sortKey,
  sortDir,
  onChange,
  onToggleDir,
}: {
  /** The fields, after an implicit first "Sin orden". */
  options: { value: string; label: string }[]
  sortKey: string | null
  sortDir: 'asc' | 'desc'
  onChange: (key: string | null) => void
  onToggleDir: () => void
}) {
  return (
    <div className="flex shrink-0 items-center gap-2">
      <span className="text-xs font-semibold text-muted-foreground">Ordenar</span>
      <div className="w-[170px]">
        <CustomSelect
          ariaLabel="Ordenar por"
          className="h-8 text-sm"
          value={sortKey ?? ''}
          onChange={(v) => onChange(v || null)}
          options={[{ value: '', label: 'Sin orden' }, ...options]}
        />
      </div>
      <IconButton
        variant="ghost"
        disabled={!sortKey}
        aria-label={sortDir === 'asc' ? 'Orden ascendente' : 'Orden descendente'}
        title={sortDir === 'asc' ? 'Ascendente' : 'Descendente'}
        onClick={onToggleDir}
      >
        <Icon
          name={sortDir === 'asc' ? 'arrow-up-narrow-wide' : 'arrow-down-wide-narrow'}
          size={16}
        />
      </IconButton>
    </div>
  )
}
