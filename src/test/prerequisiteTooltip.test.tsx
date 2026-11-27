import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const mockNavigate = vi.fn()
let mockFacilityState: {
  activeFacility: null
  facilities: { id: string; name: string; is_active: boolean }[]
  loading: boolean
} = {
  activeFacility: null,
  facilities: [{ id: 'f-1', name: 'Sede Norte', is_active: true }],
  loading: false,
}
let mockLocationState: {
  all: { id: string; facility: string; name: string }[]
  loading: boolean
} = {
  all: [],
  loading: false,
}

vi.mock('@/context/facility-context', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/context/facility-context')>()),
  useActiveFacility: () => mockFacilityState,
  useFacilityChoice: () => false,
}))

vi.mock('@/hooks/useLocations', () => ({
  useLocations: () => mockLocationState,
}))

vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => mockNavigate,
}))

import { ModuleActions } from '@/components/molecules/module-actions'
import { clearPrerequisiteTour, getPrerequisiteTour } from '@/lib/prerequisiteTour'

beforeEach(() => {
  clearPrerequisiteTour()
  mockNavigate.mockReset()
  mockFacilityState = {
    activeFacility: null,
    facilities: [{ id: 'f-1', name: 'Sede Norte', is_active: true }],
    loading: false,
  }
  mockLocationState = {
    all: [],
    loading: false,
  }
})

describe('ModuleActions prerequisite tooltip', () => {
  it('disables create button when no location exists (even with an active facility) and redirects via orange tooltip button', async () => {
    render(
      <MemoryRouter>
        <Routes>
          <Route
            path="/"
            element={<ModuleActions createLabel="Agregar animal" onCreate={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>,
    )

    const createBtn = screen.getByRole('button', { name: /Agregar animal/ })
    expect(createBtn).toBeDisabled()

    await userEvent.click(createBtn.parentElement!)
    const tooltip = await screen.findByRole('tooltip')
    expect(tooltip).toHaveTextContent('primero crea al menos una ubicación')

    const redirectBtn = screen.getByRole('button', { name: /Agregar ubicación/ })
    expect(redirectBtn.className).toContain('text-accent')
    await userEvent.click(redirectBtn)
    expect(mockNavigate).toHaveBeenCalledWith('/sedes?tour=nueva')
  })

  it('enables create button when an active facility and location exist', () => {
    mockLocationState = {
      all: [{ id: 'l-1', facility: 'f-1', name: 'Potrero 1' }],
      loading: false,
    }

    render(
      <MemoryRouter>
        <ModuleActions createLabel="Agregar animal" onCreate={vi.fn()} />
      </MemoryRouter>,
    )

    expect(screen.getByRole('button', { name: /Agregar animal/ })).toBeEnabled()
  })

  it('in salud-animal requests both location and veterinarian when both are missing, then vet only', async () => {
    const { rerender } = render(
      <MemoryRouter>
        <ModuleActions
          createLabel="Agregar vacuna"
          createRequirement="vet"
          createMissing
          onCreate={vi.fn()}
        />
      </MemoryRouter>,
    )

    // Without location or vet: requests both and persists the two-step tour flow
    const createBtn = screen.getByRole('button', { name: /Agregar vacuna/ })
    expect(createBtn).toBeDisabled()
    await userEvent.click(createBtn.parentElement!)
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'primero crea al menos una ubicación y agrega un veterinario',
    )
    const bothBtn = screen.getByRole('button', { name: /Agregar ubicación y veterinario/ })
    expect(bothBtn.className).toContain('text-accent')
    await userEvent.click(bothBtn)
    expect(getPrerequisiteTour()).toEqual({ needLocation: true, needVet: true })
    expect(mockNavigate).toHaveBeenCalledWith('/sedes?tour=nueva')

    // With location, without vet: shows vet prerequisite
    mockLocationState = {
      all: [{ id: 'l-1', facility: 'f-1', name: 'Potrero 1' }],
      loading: false,
    }
    rerender(
      <MemoryRouter>
        <ModuleActions
          createLabel="Agregar vacuna"
          createRequirement="vet"
          createMissing
          onCreate={vi.fn()}
        />
      </MemoryRouter>,
    )
    const redirectBtn = screen.getByRole('button', { name: /Agregar veterinario/ })
    expect(redirectBtn.className).toContain('text-accent')
    await userEvent.click(redirectBtn)
    expect(mockNavigate).toHaveBeenCalledWith('/usuarios?tour=veterinario')

    // With both location and vet: enabled
    rerender(
      <MemoryRouter>
        <ModuleActions
          createLabel="Agregar vacuna"
          createRequirement="vet"
          createMissing={false}
          onCreate={vi.fn()}
        />
      </MemoryRouter>,
    )
    expect(screen.getByRole('button', { name: /Agregar vacuna/ })).toBeEnabled()
  })
})
