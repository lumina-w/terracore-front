import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

vi.mock('@/context/facility-context', () => ({ useActiveFacility: vi.fn() }))

import { useActiveFacility } from '@/context/facility-context'
import { FacilityField } from '@/features/finance/FacilityField'
import { NO_FACILITY, facilityOptions } from '@/features/finance/facilityOptions'
import type { Facility } from '@/features/facilities/types'

const NORTH: Facility = {
  id: 'f-north',
  name: 'Finca Norte',
  type: 'farm',
  address: '',
  is_active: true,
  created_at: '2026-07-24T10:00:00Z',
}
const SOUTH: Facility = { ...NORTH, id: 'f-south', name: 'Finca Sur' }
const CLOSED: Facility = { ...NORTH, id: 'f-closed', name: 'Bodega vieja', is_active: false }

const values = (opts: Array<{ value: string }>) => opts.map((o) => o.value)

describe('facilityOptions', () => {
  it('offers the active facilities and "Sin sede" in the consolidated view', () => {
    expect(values(facilityOptions([SOUTH, NORTH, CLOSED], null, [null]))).toEqual([
      NO_FACILITY,
      'f-north',
      'f-south',
    ])
  })

  it('leaves out "Sin sede" while a facility is active', () => {
    // The record would vanish from the list it was created in.
    expect(values(facilityOptions([NORTH, SOUTH], 'f-north', ['f-north']))).toEqual([
      'f-north',
      'f-south',
    ])
  })

  it('keeps an inactive facility the record already has', () => {
    expect(values(facilityOptions([NORTH, CLOSED], null, ['f-closed']))).toEqual([
      NO_FACILITY,
      'f-closed',
      'f-north',
    ])
  })

  it('keeps an unassigned record editable as unassigned', () => {
    expect(values(facilityOptions([NORTH, SOUTH], 'f-north', [null]))).toContain(NO_FACILITY)
  })

  it('keeps a facility id the list no longer knows', () => {
    const opts = facilityOptions([NORTH], null, ['f-gone'])
    expect(opts.find((o) => o.value === 'f-gone')?.label).toBe('Sede actual')
  })
})

function mockContext(facilityId: string | null, facilities: Facility[] = [NORTH, SOUTH]) {
  vi.mocked(useActiveFacility).mockReturnValue({
    facilityId,
    setFacilityId: vi.fn(),
    activeFacility: facilities.find((f) => f.id === facilityId) ?? null,
    facilities,
    loading: false,
  })
}

describe('FacilityField', () => {
  beforeEach(() => mockContext(null))
  afterEach(() => vi.clearAllMocks())

  it('lets the user file the record under another facility', () => {
    mockContext('f-north')
    const onChange = vi.fn()
    render(<FacilityField id="f" value="f-north" initial="f-north" onChange={onChange} />)

    const select = screen.getByLabelText(/Sede/) as HTMLSelectElement
    expect(select.value).toBe('f-north')
    fireEvent.change(select, { target: { value: 'f-south' } })
    expect(onChange).toHaveBeenCalledWith('f-south')
  })

  it('maps "Sin sede" back to null', () => {
    const onChange = vi.fn()
    render(<FacilityField id="f" value="f-north" initial={null} onChange={onChange} />)

    fireEvent.change(screen.getByLabelText(/Sede/), { target: { value: NO_FACILITY } })
    expect(onChange).toHaveBeenCalledWith(null)
  })

  it('renders nothing when the tenant has no facility', () => {
    mockContext(null, [])
    const { container } = render(
      <FacilityField id="f" value={null} initial={null} onChange={vi.fn()} />,
    )
    expect(container).toBeEmptyDOMElement()
  })
})
