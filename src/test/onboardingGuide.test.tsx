import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

const state = vi.hoisted(() => ({
  isAdmin: true,
  facilities: [] as unknown[],
  me: { full_name: '', phone: '', farm_name: '' } as Record<string, string>,
  team: 1,
}))
vi.mock('@/hooks/useRole', () => ({
  useRole: () => ({ isAdmin: state.isAdmin, currentUserId: 'u1' }),
}))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({ facilities: state.facilities, loading: false }),
}))
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(async () => ({ ok: true, json: async () => state.me })),
  fetchAllPages: vi.fn(),
}))
vi.mock('@/features/usuarios/usuariosService', () => ({
  getUsuarios: vi.fn(async () => Array.from({ length: state.team }, (_, i) => ({ id: i }))),
}))

import { OnboardingGuide } from '@/components/shared/OnboardingGuide'

function Where() {
  const l = useLocation()
  return <p data-testid="where">{l.pathname + l.search}</p>
}

function renderGuide() {
  return render(
    <MemoryRouter initialEntries={['/panel']}>
      <OnboardingGuide />
      <Routes>
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
}

const activeFacility = { id: 'f1', name: 'Finca', is_active: true }

beforeEach(() => {
  localStorage.clear()
  state.isAdmin = true
  state.facilities = []
  state.me = { full_name: '', phone: '', farm_name: '' }
  state.team = 1
})

describe('OnboardingGuide', () => {
  it('guides a new admin through profile, users and the mandatory facility', async () => {
    renderGuide()
    expect(await screen.findByText('Deja lista tu cuenta')).toBeTruthy()
    expect(screen.getByText('0 de 3 pasos completados')).toBeTruthy()
    expect(screen.getByText('Completa tu perfil')).toBeTruthy()
    expect(screen.getByText('Agrega a tu equipo')).toBeTruthy()
    expect(screen.getByText('Crea tu sede')).toBeTruthy()
    expect(screen.getByText('Obligatoria')).toBeTruthy()
  })

  it('opens the profile dialog from the first step', async () => {
    const opened = vi.fn()
    window.addEventListener('tc:open-profile', opened)
    renderGuide()
    fireEvent.click(await screen.findByRole('button', { name: 'Completar perfil' }))
    expect(opened).toHaveBeenCalled()
    window.removeEventListener('tc:open-profile', opened)
  })

  it('leads to the screens that open their create form', async () => {
    renderGuide()
    fireEvent.click(await screen.findByRole('button', { name: 'Agregar usuarios' }))
    expect(screen.getByTestId('where').textContent).toBe('/usuarios?invitar=1')
  })

  it('leads straight to creating the facility', async () => {
    renderGuide()
    fireEvent.click(await screen.findByRole('button', { name: 'Crear sede' }))
    expect(screen.getByTestId('where').textContent).toBe('/sedes?nueva=1')
  })

  it('marks done steps and drops the rest of the buttons', async () => {
    state.me = { full_name: 'Ana', phone: '+57 3001234567', farm_name: 'La Aurora' }
    state.facilities = [activeFacility]
    renderGuide()
    expect(await screen.findByText('2 de 3 pasos completados')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Completar perfil' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Crear sede' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Agregar usuarios' })).toBeTruthy()
  })

  it('disappears once the account is set up', async () => {
    state.me = { full_name: 'Ana', phone: '+57 3001234567', farm_name: 'La Aurora' }
    state.facilities = [activeFacility]
    state.team = 3
    renderGuide()
    await waitFor(() => expect(screen.queryByText('Deja lista tu cuenta')).toBeNull())
  })

  it('can be hidden, and stays hidden', async () => {
    const { unmount } = renderGuide()
    fireEvent.click(await screen.findByRole('button', { name: 'Ocultar guía' }))
    expect(screen.queryByText('Deja lista tu cuenta')).toBeNull()
    unmount()
    renderGuide()
    await waitFor(() => expect(screen.queryByText('Deja lista tu cuenta')).toBeNull())
  })

  it('is for administrators only', async () => {
    state.isAdmin = false
    renderGuide()
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByText('Deja lista tu cuenta')).toBeNull()
  })
})
