import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

vi.mock('@/context/facility-context', () => ({ useActiveFacility: vi.fn() }))

import { useActiveFacility } from '@/context/facility-context'
import { FacilityField } from '@/features/finance/FacilityField'
import { NO_FACILITY, facilityOptions } from '@/features/finance/facilityOptions'
import type { Facility } from '@/features/facilities/types'

/** Opens the shared select labelled Sede and returns its menu. */
function openSede(): HTMLElement {
  fireEvent.click(screen.getByLabelText(/Sede/))
  return document.querySelector('[data-cs-drop]') as HTMLElement
}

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
  it('offers the active facilities and "Sin sede" only for a record that has none', () => {
    expect(values(facilityOptions([SOUTH, NORTH, CLOSED], null, [null]))).toEqual([
      NO_FACILITY,
      'f-north',
      'f-south',
    ])
  })

  it('never offers "Sin sede" for a new record: a facility is mandatory', () => {
    expect(values(facilityOptions([SOUTH, NORTH, CLOSED], null, [null], true))).toEqual([
      'f-north',
      'f-south',
    ])
  })

  it('does not offer "Sin sede" to a record that already has a facility', () => {
    // The server refuses to take the facility away from a record that has one.
    expect(values(facilityOptions([NORTH, SOUTH], null, ['f-north']))).toEqual([
      'f-north',
      'f-south',
    ])
    expect(values(facilityOptions([NORTH, SOUTH], 'f-north', ['f-north']))).toEqual([
      'f-north',
      'f-south',
    ])
  })

  it('keeps an inactive facility the record already has', () => {
    expect(values(facilityOptions([NORTH, CLOSED], null, ['f-closed']))).toEqual([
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

    expect(screen.getByLabelText(/Sede/)).toHaveTextContent('Finca Norte')
    fireEvent.mouseDown(within(openSede()).getByText('Finca Sur'))
    expect(onChange).toHaveBeenCalledWith('f-south')
  })

  it('maps "Sin sede" back to null', () => {
    const onChange = vi.fn()
    render(<FacilityField id="f" value="f-north" initial={null} onChange={onChange} />)

    fireEvent.mouseDown(within(openSede()).getByText(/^Sin sede/))
    expect(onChange).toHaveBeenCalledWith(null)
  })

  it('picks the only facility for a new record, so it is never saved without one', () => {
    mockContext(null, [NORTH])
    const onChange = vi.fn()
    render(<FacilityField id="f" value={null} initial={null} onChange={onChange} isNew />)
    expect(onChange).toHaveBeenCalledWith('f-north')
    expect(screen.getByLabelText(/Sede/)).toBeDisabled()
  })

  it('defaults and locks the only active facility on edit too', () => {
    mockContext(null, [NORTH])
    const onChange = vi.fn()
    render(<FacilityField id="f" value="f-closed" initial="f-closed" onChange={onChange} />)
    expect(onChange).toHaveBeenCalledWith('f-north')
    expect(screen.getByLabelText(/Sede/)).toBeDisabled()
  })

  it('asks a new record to pick one when there are several, with no "Sin sede" option', () => {
    mockContext(null, [NORTH, SOUTH])
    const onChange = vi.fn()
    render(<FacilityField id="f" value={null} initial={null} onChange={onChange} isNew />)

    expect(onChange).not.toHaveBeenCalled()
    const labels = Array.from(openSede().querySelectorAll('button')).map((o) => o.textContent)
    expect(labels).toEqual(['Elige una sede', 'Finca Norte', 'Finca Sur'])
  })

  it('renders nothing when the tenant has no facility', () => {
    mockContext(null, [])
    const { container } = render(
      <FacilityField id="f" value={null} initial={null} onChange={vi.fn()} />,
    )
    expect(container).toBeEmptyDOMElement()
  })
})
