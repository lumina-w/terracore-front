import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { FacilityField } from '@/components/molecules/form-modal'
import { facilityFieldState } from '@/lib/facilityField'

const ONE = [{ id: 'f-1', name: 'Finca Norte', is_active: true }]
const TWO = [...ONE, { id: 'f-2', name: 'Finca Sur', is_active: true }]

describe('facilityFieldState', () => {
  it('locks a new record to the only active facility', () => {
    expect(facilityFieldState(ONE, undefined, false)).toMatchObject({
      locked: true,
      shown: true,
      defaultId: 'f-1',
    })
  })

  it('hides the field on create when there are several (the header decides)', () => {
    expect(facilityFieldState(TWO, undefined, false)).toMatchObject({
      locked: false,
      shown: false,
      defaultId: '',
    })
  })

  it('shows a dropdown on edit with several facilities, and always locks a single one', () => {
    expect(facilityFieldState(TWO, 'f-2', true)).toMatchObject({ locked: false, shown: true })
    expect(facilityFieldState(ONE, null, true)).toMatchObject({ locked: true, shown: true })
  })

  it('ignores inactive facilities when deciding the lock', () => {
    const withInactive = [...ONE, { id: 'f-3', name: 'Vieja', is_active: false }]
    expect(facilityFieldState(withInactive, undefined, false).locked).toBe(true)
  })
})

describe('FacilityField', () => {
  it('shows the locked facility as a disabled input', () => {
    render(
      <FacilityField
        id="x-sede"
        facilities={ONE}
        state={facilityFieldState(ONE, undefined, false)}
        hadFacility={false}
        value="f-1"
        onChange={() => {}}
      />,
    )
    const input = screen.getByLabelText(/^Sede/, { selector: 'input' })
    expect(input).toHaveValue('Finca Norte')
    expect(input).toBeDisabled()
  })
})
