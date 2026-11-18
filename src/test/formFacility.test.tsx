import { useState } from 'react'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const facilityCtx = vi.hoisted(() => ({
  value: {
    facilityId: 'f-2' as string | null,
    activeFacility: { id: 'f-2', name: 'Finca sur', is_active: true } as {
      id: string
      name: string
      is_active: boolean
    } | null,
    facilities: [],
  },
}))

vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => facilityCtx.value,
}))

import { FormFacility } from '@/components/molecules/form-modal'
import { facilityFieldState } from '@/lib/facilityField'

const TWO = [
  { id: 'f-1', name: 'Finca norte' },
  { id: 'f-2', name: 'Finca sur' },
]

/** A create form's draft facility, the way every module page holds it. */
function CreateDraft({ onFacility }: { onFacility?: (id: string) => void }) {
  const [facility, setFacility] = useState('')
  return (
    <>
      <FormFacility
        id="sede"
        facilities={TWO}
        state={facilityFieldState(TWO, null, false)}
        hadFacility={false}
        value={facility}
        onChange={(v) => {
          setFacility(v)
          onFacility?.(v)
        }}
      />
      <output data-testid="draft">{facility}</output>
    </>
  )
}

describe('FormFacility', () => {
  beforeEach(() => {
    facilityCtx.value = {
      facilityId: 'f-2',
      activeFacility: { id: 'f-2', name: 'Finca sur', is_active: true },
      facilities: [],
    }
  })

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

  it('copies the header facility into a create draft, so Ubicación can list its places', async () => {
    render(<CreateDraft />)
    await waitFor(() => expect(screen.getByTestId('draft')).toHaveTextContent('f-2'))
  })

  it('asks for the facility on a create when the header is on "all"', async () => {
    facilityCtx.value = { facilityId: null, activeFacility: null, facilities: [] }
    const picked = vi.fn()
    render(<CreateDraft onFacility={picked} />)
    expect(screen.getByTestId('draft')).toBeEmptyDOMElement()
    await userEvent.click(screen.getByText('Seleccionar sede'))
    await userEvent.click(await screen.findByText('Finca norte'))
    expect(picked).toHaveBeenCalledWith('f-1')
    expect(screen.getByTestId('draft')).toHaveTextContent('f-1')
    expect(screen.queryByText('Sin sede')).toBeNull()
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

  it('does not overwrite the facility of an edit', () => {
    const onChange = vi.fn()
    render(
      <FormFacility
        id="sede"
        facilities={TWO}
        state={facilityFieldState(TWO, 'f-1', true)}
        hadFacility
        value="f-1"
        onChange={onChange}
      />,
    )
    expect(onChange).not.toHaveBeenCalled()
  })
})
