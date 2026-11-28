import { Icon } from '@/components/ui/icon'
import { useActiveFacility, useFacilityChoice } from '@/context/facility-context'
import { FACILITY_TYPE_LABEL } from '@/features/facilities/types'
import { cn } from '@/lib/utils'

/**
 * Header badge next to "Sincronizado" that says out loud whether the numbers on
 * screen are consolidated or from one facility.
 *
 * It reads the active facility itself and hides on the same criterion as the
 * selector, `useFacilityChoice`: without `showSingle`, a badge without the
 * selector would label a scope the user cannot change.
 *
 * `showSingle` overrides that hide rule in the app header next to "Sincronizado"
 * so accounts with a single active facility still see which facility they are in.
 *
 * `scoped` can keep the badge consolidated ("Todas las sedes") even while a
 * facility is selected.
 */
export function ScopeBadge({
  scoped = true,
  showSingle = false,
  className,
}: {
  scoped?: boolean
  showSingle?: boolean
  className?: string
}) {
  const { activeFacility, facilities, loading } = useActiveFacility()
  const hasChoice = useFacilityChoice()

  const soleFacility =
    showSingle && scoped && !hasChoice && !loading
      ? (() => {
          const active = (facilities ?? []).filter((f) => f.is_active)
          return active.length === 1 ? active[0] : null
        })()
      : null

  if (!hasChoice && !soleFacility) return null

  const facility = scoped ? (activeFacility ?? soleFacility) : null
  const typeLabel = facility ? FACILITY_TYPE_LABEL[facility.type] : undefined
  const label = facility
    ? typeLabel
      ? `${facility.name} · ${typeLabel}`
      : facility.name
    : 'Todas las sedes'

  return (
    <span
      title={label}
      className={cn(
        'inline-flex h-7 min-w-0 items-center gap-1.5 rounded-pill border px-2.5 text-xs font-semibold whitespace-nowrap',
        facility
          ? 'bg-primary-50 text-primary border-primary-100'
          : 'bg-muted text-muted-foreground border-border',
        className,
      )}
    >
      <Icon name={facility ? 'map-pin' : 'layers'} size={13} className="shrink-0" />
      <span className="truncate">{label}</span>
    </span>
  )
}
