import { Icon } from '@/components/ui/icon'
import { useActiveFacility, useFacilityChoice } from '@/context/facility-context'
import { FACILITY_TYPE_LABEL } from '@/features/facilities/types'
import { readStatusCache } from '@/lib/statusCache'
import { isProfessionalOrEnterprise } from '@/lib/plan'
import { cn } from '@/lib/utils'

/**
 * Says out loud whether the numbers on screen are consolidated or from one
 * facility. Without it the same layout shows two different things and the only
 * clue is the header picker, which is easy to miss.
 *
 * It reads the active facility itself and hides on the same criterion as that
 * picker, `useFacilityChoice`: a badge left on screen without the selector
 * labels a scope the user cannot change, and every page would otherwise have to
 * remember the condition on its own.
 *
 * `scoped` is for the screens whose data ignores the picker. Passing false keeps
 * the badge honest, saying "Todas las sedes" while a facility is selected.
 *
 * `inModule` marks the header of a module list (and Finanzas): there Profesional and
 * Enterprise do not show the badge at all (the header names the active facility).
 */
export function ScopeBadge({
  scoped = true,
  inModule = false,
  className,
}: {
  scoped?: boolean
  inModule?: boolean
  className?: string
}) {
  const { activeFacility } = useActiveFacility()
  const hasChoice = useFacilityChoice()
  // The saved status, not a request of its own: AppLayout keeps it fresh.
  const plan = inModule ? readStatusCache<{ plan?: string }>()?.plan : undefined

  if (!hasChoice) return null
  if (inModule && isProfessionalOrEnterprise(plan)) return null

  const facility = scoped ? activeFacility : null

  return (
    <span
      className={cn(
        'inline-flex h-7 items-center gap-1.5 rounded-pill border px-2.5 text-xs font-semibold whitespace-nowrap',
        facility
          ? 'bg-primary-50 text-primary border-primary-100'
          : 'bg-muted text-muted-foreground border-border',
        className,
      )}
    >
      <Icon name={facility ? 'map-pin' : 'layers'} size={13} />
      {facility ? `${facility.name} · ${FACILITY_TYPE_LABEL[facility.type]}` : 'Todas las sedes'}
    </span>
  )
}
