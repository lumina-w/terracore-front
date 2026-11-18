import { Icon } from '@/components/ui/icon'
import { NativeSelect } from '@/components/molecules/native-select'
import {
  pickableFacilities,
  useActiveFacility,
  useFacilityChoice,
} from '@/context/facility-context'
import { FACILITY_TYPE_LABEL } from '@/features/facilities/types'
import { cn } from '@/lib/utils'

/**
 * Header picker for the active facility. Hidden while there is nothing to
 * choose from, on the shared criterion of `useFacilityChoice`. Without
 * `allowAll` (Profesional and Enterprise) it only switches between facilities: no "Todas las sedes".
 */
export function FacilitySelector({
  className,
  allowAll = true,
}: {
  className?: string
  allowAll?: boolean
}) {
  const { facilityId, setFacilityId, facilities } = useActiveFacility()
  const hasChoice = useFacilityChoice()

  if (!hasChoice) return null

  return (
    <div className={cn('relative', className)}>
      <label htmlFor="active-facility" className="sr-only">
        Sede activa
      </label>
      <NativeSelect
        id="active-facility"
        size="sm"
        value={facilityId ?? ''}
        onChange={(e) => setFacilityId(e.target.value || null)}
        className={cn(
          'pl-8 pr-7 max-w-[200px] truncate rounded-full bg-muted',
          'text-xs font-medium text-muted-foreground',
          facilityId && 'border-primary bg-primary-50 text-primary font-semibold',
        )}
        title="Sede activa"
      >
        {(allowAll || !facilityId) && <option value="">Todas las sedes</option>}
        {pickableFacilities(facilities).map((f) => (
          <option key={f.id} value={f.id}>
            {f.name} ({FACILITY_TYPE_LABEL[f.type]})
          </option>
        ))}
      </NativeSelect>
      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
        <Icon name="map-pin" size={14} />
      </span>
    </div>
  )
}
