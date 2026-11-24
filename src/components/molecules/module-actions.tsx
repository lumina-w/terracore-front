import { Button, type ButtonProps } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Tooltip } from '@/components/ui/info-tip'
import { ImportButton } from '@/components/shared/ImportButton'
import { ExportButton } from '@/components/shared/ExportButton'
import { ImportExportButton } from '@/components/shared/ImportExportButton'
import { ExportLockedModal } from '@/components/shared/ExportLockedModal'
import { DeleteButton } from '@/components/ui/action-buttons'
import { useActiveFacility } from '@/context/facility-context'
import { useLocations } from '@/hooks/useLocations'
import { startPrerequisiteTour } from '@/lib/prerequisiteTour'
import { cn } from '@/lib/utils'
import React from 'react'
import { useInRouterContext, useNavigate } from 'react-router-dom'

/**
 * The header actions of every module list, always in this order:
 * Limpiar filtros, Importar, Exportar, then the module's create button with its
 * own icon. With both Importar and Exportar (the plans that sell export) they fold
 * into one "Importar/Exportar" menu button. Each action is left out when its handler is missing (no permission).
 * On a phone the buttons share the row; the create button is never repeated
 * inside the table or the empty state.
 *
 * In a module with tabs the actions belong to its main tab: on the others pass
 * `actionsVisible={false}` and the buttons fold away (and come back) with a
 * transition instead of popping, so the header, the summary cards and the
 * table under it never jump.
 *
 * When the create button changes with the tab (Finanzas: "Nueva venta", "Nuevo
 * gasto"), its icon and text swap with a short fade, and while the actions fold
 * away they keep the last tab's button instead of emptying mid-fold. Feed it
 * from `useTabActions`. A list without filters in the header leaves out
 * `onClearFilters`.
 *
 * `exportLocked` (the plan does not sell export, `csvExportLocked` of
 * `useModuleAccess`) shows "Exportar CSV" with a lock when there is no `onExport`:
 * its click says export is Profesional's and offers the way up (`ExportLockedModal`).
 *
 * Selecting rows (one, several or all) brings in "Eliminar N <items>" between
 * Limpiar filtros and Importar, with the same fold, and takes it away when the
 * selection clears. Pass `selectedCount`, `onDeleteSelected` (left out without
 * permission) and the item's name in singular and plural.
 */
export function ModuleActions({
  onClearFilters,
  hasActiveFilter,
  onImport,
  onExport: exportHandler,
  exportDisabled,
  exportLocked = false,
  createLabel,
  createIcon,
  onCreate,
  createDisabled,
  createRequirement = 'facility',
  createMissing = false,
  persistClearFilters: _persistClearFilters = false,
  persistExport: _persistExport = false,
  actionsVisible = true,
  tabDisabledTip = 'Disponible solo en la pestaña principal.',
  selectedCount = 0,
  onDeleteSelected,
  itemLabel,
  className,
}: {
  onClearFilters?: () => void
  hasActiveFilter?: boolean
  onImport?: () => void
  onExport?: () => void
  exportDisabled?: boolean
  /** The plan does not sell export: with no `onExport`, the button shows with a lock. */
  exportLocked?: boolean
  createLabel?: string
  createIcon?: string
  onCreate?: () => void
  /** The create button shows but cannot be used yet (Nueva compra without suppliers). */
  createDisabled?: boolean
  /** Prerequisite required before creating records in this module. Defaults to `'facility'`. */
  createRequirement?: 'facility' | 'vet' | 'none'
  /** Used with `createRequirement="vet"` when no veterinarian is registered yet. */
  createMissing?: boolean
  /** Kept for backwards compatibility; buttons now stay visible across tab switches. */
  persistClearFilters?: boolean
  /** Kept for backwards compatibility; buttons now stay visible across tab switches. */
  persistExport?: boolean
  actionsVisible?: boolean
  /** Tooltip shown on buttons that are disabled because the active tab does not support them. */
  tabDisabledTip?: string
  selectedCount?: number
  onDeleteSelected?: () => void
  /** What a row is, e.g. `['animal', 'animales']`, for "Eliminar 3 animales". */
  itemLabel?: [singular: string, plural: string]
  className?: string
}) {
  const { facilities, loading: facilitiesLoading } = useActiveFacility()
  const { all: allLocations, loading: locationsLoading } = useLocations()
  const inRouter = useInRouterContext()
  const [lockOpen, setLockOpen] = React.useState(false)
  // The upgrade link needs the router; outside one the button stays out, as before.
  const locked = !exportHandler && exportLocked && inRouter
  const onExport = exportHandler ?? (locked ? () => setLockOpen(true) : undefined)

  const missingFacility =
    createRequirement !== 'none' &&
    !facilitiesLoading &&
    Array.isArray(facilities) &&
    !facilities.some((f) => f.is_active)
  const missingLocation =
    createRequirement !== 'none' &&
    !locationsLoading &&
    Array.isArray(allLocations) &&
    allLocations.length === 0
  const missingVet = createRequirement === 'vet' && createMissing
  const needsLocation = missingFacility || missingLocation
  const needsVet = missingVet
  const hasMissingPrereq = needsLocation || needsVet

  // While the button folds away it keeps the last count instead of reading "Eliminar 0".
  const lastCount = React.useRef(selectedCount)
  if (selectedCount > 0) lastCount.current = selectedCount
  const count = lastCount.current
  const deleteLabel = itemLabel
    ? `Eliminar ${count} ${count === 1 ? itemLabel[0] : itemLabel[1]}`
    : `Eliminar ${count}`
  const lastCreate = React.useRef<CreateAction | null>(null)
  if ((actionsVisible || !lastCreate.current) && onCreate && createLabel) {
    lastCreate.current = {
      label: createLabel,
      icon: createIcon,
      onCreate,
      disabled: createDisabled,
    }
  }
  const create = actionsVisible
    ? onCreate && createLabel
      ? lastCreate.current
      : null
    : lastCreate.current
  const tabDisabled = !actionsVisible
  return (
    <div className={cn('flex flex-wrap items-center gap-2 max-lg:w-full lg:justify-end', className)}>
      <div
        data-module-actions
        data-visible={actionsVisible}
        className="flex flex-wrap items-center gap-2 max-lg:w-full lg:w-max lg:justify-end"
      >
        {onClearFilters && (
          <ClearFiltersButton
            className="max-lg:flex-1"
            disabled={!hasActiveFilter}
            onClick={onClearFilters}
          />
        )}
        {onDeleteSelected && (
          <Fold
            data-selection-delete
            open={selectedCount > 0}
            closedClassName="grid-cols-[0fr] -ml-2"
            openClassName="grid-cols-[1fr] max-lg:flex-1"
          >
            <DeleteButton className="w-max max-lg:w-full" onClick={onDeleteSelected}>
              {deleteLabel}
            </DeleteButton>
          </Fold>
        )}
        {onImport && onExport ? (
          <ImportExportButton
            className="max-lg:flex-1"
            onImport={onImport}
            onExport={onExport}
            importDisabled={tabDisabled}
            importDisabledTip={tabDisabledTip}
            exportDisabled={exportDisabled}
            exportLocked={locked}
          />
        ) : (
          <>
            {onImport &&
              (tabDisabled ? (
                <Tooltip tip={tabDisabledTip} className="max-lg:flex-1">
                  <ImportButton className="w-full" disabled onClick={onImport} />
                </Tooltip>
              ) : (
                <ImportButton className="max-lg:flex-1" onClick={onImport} />
              ))}
            {onExport && (
              <ExportButton
                className="max-lg:flex-1"
                disabled={exportDisabled}
                locked={locked}
                onClick={onExport}
              />
            )}
          </>
        )}
        {create &&
          (() => {
            // Icon and text are keyed on the label so a new tab's button fades in instead of
            // snapping. They share the button's children array, so their keys must differ:
            // with the same key React keeps the old icons and stacks them.
            const isDisabled = tabDisabled || create.disabled || hasMissingPrereq
            const button = (
              <Button
                variant="primary"
                iconLeft={
                  <Icon
                    key={`icon:${create.label}`}
                    name={create.icon ?? 'plus'}
                    size={16}
                    className={SWAP}
                  />
                }
                className={cn(
                  tabDisabled ? 'w-full' : 'max-lg:flex-1',
                  !tabDisabled && hasMissingPrereq && 'pointer-events-none',
                )}
                disabled={isDisabled}
                onClick={create.onCreate}
              >
                <span key={`text:${create.label}`} className={SWAP}>
                  {create.label}
                </span>
              </Button>
            )
            if (tabDisabled) {
              return (
                <Tooltip tip={tabDisabledTip} className="max-lg:flex-1">
                  {button}
                </Tooltip>
              )
            }
            if (!hasMissingPrereq) return button
              const tipMessage =
                needsLocation && needsVet
                  ? 'Para registrar en salud animal, primero crea al menos una ubicación y agrega un veterinario.'
                  : needsVet
                    ? 'Para registrar en salud animal, primero agrega al menos un veterinario.'
                    : 'Para agregar registros, primero crea al menos una ubicación.'
              const ctaLabel =
                needsLocation && needsVet
                  ? 'Crear ubicación y veterinario'
                  : needsVet
                    ? 'Agregar veterinario'
                    : 'Crear ubicación'
              const ctaIcon = needsLocation ? 'map-pin' : 'user-plus'
              return (
                <Tooltip
                  interactive
                  className="max-lg:flex-1"
                  tip={
                    <div className="flex flex-col items-start gap-1.5">
                      <span>{tipMessage}</span>
                      {inRouter ? (
                        <PrerequisiteTourButton
                          label={ctaLabel}
                          icon={ctaIcon}
                          needLocation={needsLocation}
                          needVet={needsVet}
                        />
                      ) : (
                        <Button
                          variant="tertiary"
                          size="sm"
                          className="h-auto px-0 py-0.5 text-xs"
                          iconLeft={<Icon name={ctaIcon} size={13} />}
                          onClick={() => {
                            startPrerequisiteTour({
                              needLocation: needsLocation,
                              needVet: needsVet,
                            })
                          }}
                        >
                          {ctaLabel}
                        </Button>
                      )}
                    </div>
                  }
                >
                  {button}
                </Tooltip>
              )
            })()}
      </div>
      {lockOpen && <ExportLockedModal onClose={() => setLockOpen(false)} />}
    </div>
  )
}

const SWAP = 'animate-tc-fade-up motion-reduce:animate-none'

function PrerequisiteTourButton({
  label,
  icon,
  needLocation,
  needVet,
}: {
  label: string
  icon: string
  needLocation: boolean
  needVet: boolean
}) {
  const navigate = useNavigate()
  return (
    <Button
      variant="tertiary"
      size="sm"
      className="h-auto px-0 py-0.5 text-xs"
      iconLeft={<Icon name={icon} size={13} />}
      onClick={() => {
        startPrerequisiteTour({ needLocation, needVet })
        navigate(needLocation ? '/sedes?tour=nueva' : '/usuarios?tour=veterinario')
      }}
    >
      {label}
    </Button>
  )
}

interface CreateAction {
  label: string
  icon?: string
  onCreate: () => void
  disabled?: boolean
}

/**
 * The fold of the module actions: a one-cell grid whose track eases between 0fr and
 * 1fr (across, down or both, per the classes), fading with it. Folded, its content is
 * `inert` and hidden from assistive tech.
 */
function Fold({
  open,
  className,
  openClassName,
  closedClassName,
  children,
  ...rest
}: {
  open: boolean
  className?: string
  openClassName: string
  closedClassName: string
  children: React.ReactNode
} & Record<`data-${string}`, unknown>) {
  return (
    <div
      {...rest}
      data-visible={open}
      inert={!open}
      aria-hidden={!open || undefined}
      className={cn(
        'grid transition-[grid-template-columns,grid-template-rows,opacity,margin] duration-300 ease-out motion-reduce:transition-none',
        className,
        open ? cn('opacity-100', openClassName) : cn('opacity-0', closedClassName),
      )}
    >
      <div className="min-h-0 min-w-0 overflow-hidden">{children}</div>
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
