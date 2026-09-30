import { Icon } from '@/components/ui/icon'
import {
  pickableFacilities,
  useActiveFacility,
  useFacilityChoice,
} from '@/context/facility-context'
import { FACILITY_TYPE_LABEL } from '@/features/facilities/types'
import { cn } from '@/lib/utils'

/**
 * Header picker for the active facility. Hidden while there is nothing to
 * choose from, on the shared criterion of `useFacilityChoice`.
 */
export function FacilitySelector({ className }: { className?: string }) {
  const { facilityId, setFacilityId, facilities } = useActiveFacility()
  const hasChoice = useFacilityChoice()

  if (!hasChoice) return null

  return (
    <div className={cn('relative', className)}>
      <label htmlFor="active-facility" className="sr-only">
        Sede activa
      </label>
      <select
        id="active-facility"
        value={facilityId ?? ''}
        onChange={(e) => setFacilityId(e.target.value || null)}
        className={cn(
          'appearance-none h-9 pl-8 pr-7 max-w-[200px] truncate rounded-full border border-border bg-muted',
          'text-xs font-medium text-muted-foreground cursor-pointer',
          'focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring',
          'transition-[border-color,box-shadow] duration-[120ms]',
          facilityId && 'border-primary bg-primary-50 text-primary font-semibold',
        )}
        title="Sede activa"
      >
        <option value="">Todas las sedes</option>
        {pickableFacilities(facilities).map((f) => (
          <option key={f.id} value={f.id}>
            {f.name} ({FACILITY_TYPE_LABEL[f.type]})
          </option>
        ))}
      </select>
      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
        <Icon name="map-pin" size={14} />
      </span>
      <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground">
        <Icon name="chevron-down" size={14} />
      </span>
    </div>
  )
}
