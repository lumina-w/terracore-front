import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

const ctx = vi.hoisted(() => ({
  facilities: [] as unknown[],
  setFacilityId: vi.fn(),
  isAdmin: true,
}))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({
    facilityId: null,
    facilities: ctx.facilities,
    setFacilityId: ctx.setFacilityId,
    loading: false,
    activeFacility: null,
  }),
}))
vi.mock('@/hooks/useRole', () => ({ useRole: () => ({ isAdmin: ctx.isAdmin }) }))

import { FacilityRequiredModal } from '@/components/shared/FacilityRequiredModal'
import { announceFacilityRequired } from '@/lib/facilityGuard'

const fac = (id: string, name: string) => ({
  id,
  name,
  type: 'farm',
  address: '',
  is_active: true,
  created_at: '',
})

function Where() {
  const l = useLocation()
  return <p data-testid="where">{l.pathname + l.search}</p>
}

function renderModal() {
  return render(
    <MemoryRouter initialEntries={['/animales']}>
      <FacilityRequiredModal />
      <Routes>
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  ctx.facilities = []
  ctx.isAdmin = true
  ctx.setFacilityId.mockReset()
})
afterEach(() => vi.restoreAllMocks())

describe('FacilityRequiredModal', () => {
  it('renders nothing until a write is refused', () => {
    renderModal()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('offers the admin a direct way to create the first facility', () => {
    renderModal()
    act(() => announceFacilityRequired('none'))

    expect(screen.getByRole('dialog', { name: 'Primero crea una sede' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Agregar sede/ }))

    expect(screen.getByTestId('where').textContent).toBe('/sedes?nueva=1')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('tells a non-admin to ask an administrator, with no create button', () => {
    ctx.isAdmin = false
    renderModal()
    act(() => announceFacilityRequired('none'))

    expect(screen.getByText(/Pídele a un administrador/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Agregar sede/ })).toBeNull()
  })

  it('lets the user pick a facility when several exist and the header is on "all"', () => {
    ctx.facilities = [fac('f1', 'Finca Norte'), fac('f2', 'Finca Sur')]
    renderModal()
    act(() => announceFacilityRequired('choose'))

    fireEvent.click(screen.getByRole('button', { name: /Finca Sur/ }))

    expect(ctx.setFacilityId).toHaveBeenCalledWith('f2')
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
