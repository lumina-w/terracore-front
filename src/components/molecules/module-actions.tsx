import { Button, type ButtonProps } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { ImportButton } from '@/components/shared/ImportButton'
import { ExportButton } from '@/components/shared/ExportButton'
import { ScopeBadge } from '@/components/shared/ScopeBadge'

/**
 * The header actions of every module list, always in this order: scope badge,
 * Limpiar filtros, Importar, Exportar, then the module's create button with its
 * own icon. Each action is left out when its handler is missing (no permission).
 * On a phone the buttons share the row; the create button is never repeated
 * inside the table or the empty state.
 */
export function ModuleActions({
  onClearFilters,
  hasActiveFilter,
  onImport,
  onExport,
  exportDisabled,
  createLabel,
  createIcon,
  onCreate,
  showScope = true,
}: {
  onClearFilters: () => void
  hasActiveFilter: boolean
  onImport?: () => void
  onExport?: () => void
  exportDisabled?: boolean
  createLabel?: string
  createIcon?: string
  onCreate?: () => void
  showScope?: boolean
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 max-md:w-full">
      {showScope && <ScopeBadge className="max-md:mr-auto" />}
      <ClearFiltersButton
        className="max-md:flex-1"
        disabled={!hasActiveFilter}
        onClick={onClearFilters}
      />
      {onImport && <ImportButton className="max-md:flex-1" onClick={onImport} />}
      {onExport && (
        <ExportButton className="max-md:flex-1" disabled={exportDisabled} onClick={onExport} />
      )}
      {onCreate && createLabel && (
        <Button
          variant="primary"
          iconLeft={<Icon name={createIcon ?? 'plus'} size={16} />}
          className="max-md:flex-1"
          onClick={onCreate}
        >
          {createLabel}
        </Button>
      )}
    </div>
  )
}

/** The one "Limpiar filtros" button of the app: outline, filter-x icon. */
export function ClearFiltersButton({
  children = 'Limpiar filtros',
  ...props
}: Omit<ButtonProps, 'variant' | 'iconLeft' | 'iconRight'>) {
  return (
    <Button variant="outline" iconLeft={<Icon name="filter-x" size={16} />} {...props}>
      {children}
    </Button>
  )
}
