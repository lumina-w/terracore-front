import { useMemo } from 'react'
import { useActiveFacility } from '@/context/facility-context'
import { NO_FACILITY, facilityOptions } from './facilityOptions'
import { Field, SelectNative } from './ui'

/**
 * Facility selector for the purchase and loss forms. The draft starts on the
 * facility active in the header; `initial` is the value the form opened with,
 * kept as an option so editing never reassigns a record on its own. Renders
 * nothing when the tenant has no facility to choose.
 */
export function FacilityField({
  id,
  value,
  initial,
  onChange,
}: {
  id: string
  value: string | null
  initial: string | null
  onChange: (facility: string | null) => void
}) {
  const { facilities, facilityId } = useActiveFacility()
  const options = useMemo(
    () => facilityOptions(facilities, facilityId, [initial]),
    [facilities, facilityId, initial],
  )

  if (!options.some((o) => o.value !== NO_FACILITY)) return null

  const allowsNone = options.some((o) => o.value === NO_FACILITY)
  return (
    <Field id={id} label="Sede" required={!allowsNone} optional={allowsNone}>
      <SelectNative
        id={id}
        value={value ?? NO_FACILITY}
        onChange={(v) => onChange(v === NO_FACILITY ? null : v)}
        options={options}
      />
    </Field>
  )
}
