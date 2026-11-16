import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({
    facilityId: 'f-2',
    activeFacility: { id: 'f-2', name: 'Finca sur' },
    facilities: [],
  }),
}))

import { FormFacility } from '@/components/molecules/form-modal'
import { facilityFieldState } from '@/lib/facilityField'

const TWO = [
  { id: 'f-1', name: 'Finca norte' },
  { id: 'f-2', name: 'Finca sur' },
]

describe('FormFacility', () => {
  it('shows the Sede read-only on a create with several facilities: the header one', () => {
    render(
      <FormFacility
        id="sede"
        facilities={TWO}
        state={facilityFieldState(TWO, null, false)}
        hadFacility={false}
        value=""
        onChange={() => {}}
      />,
    )
    const box = screen.getByLabelText(/^Sede/)
    expect(box).toBeDisabled()
    expect(box).toHaveValue('Finca sur')
  })

  it('lets an edit pick the facility', () => {
    render(
      <FormFacility
        id="sede"
        facilities={TWO}
        state={facilityFieldState(TWO, 'f-1', true)}
        hadFacility
        value="f-1"
        onChange={() => {}}
      />,
    )
    expect(screen.getByText('Sede')).toBeInTheDocument()
    expect(screen.queryByDisplayValue('Finca sur')).toBeNull()
  })
})
