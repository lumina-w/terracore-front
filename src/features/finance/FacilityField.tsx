import { useEffect, useMemo } from 'react'
import { useActiveFacility } from '@/context/facility-context'
import { NO_FACILITY, facilityOptions } from './facilityOptions'
import { Field } from './ui'
import { CustomSelect } from '@/components/shared/form-fields'

/**
 * Facility selector for the purchase and loss forms. The draft starts on the
 * facility active in the header; `initial` is the value the form opened with,
 * kept as an option so editing never reassigns a record on its own. A new record
 * must have a facility (`isNew`): with a single one it is picked for the user,
 * with several the field asks for a choice. Renders nothing when the tenant has no
 * facility to choose (the save then opens the "create your first facility" dialog).
 */
export function FacilityField({
  id,
  value,
  initial,
  onChange,
  isNew = false,
}: {
  id: string
  value: string | null
  initial: string | null
  onChange: (facility: string | null) => void
  isNew?: boolean
}) {
  const { facilities, facilityId } = useActiveFacility()
  const options = useMemo(
    () => facilityOptions(facilities, facilityId, [initial], isNew),
    [facilities, facilityId, initial, isNew],
  )
  const real = options.filter((o) => o.value !== NO_FACILITY)
  const allowsNone = options.some((o) => o.value === NO_FACILITY)
  const unpicked = isNew && value === null

  // The only facility the tenant has is the one the record goes to.
  useEffect(() => {
    if (unpicked && real.length === 1) onChange(real[0].value)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unpicked, real.length])

  if (real.length === 0) return null

  return (
    <Field id={id} label="Sede" required={!allowsNone} optional={allowsNone}>
      <CustomSelect
        id={id}
        value={value ?? NO_FACILITY}
        onChange={(v) => onChange(v === NO_FACILITY ? null : v)}
        options={unpicked ? [{ value: NO_FACILITY, label: 'Elige una sede' }, ...options] : options}
      />
    </Field>
  )
}
