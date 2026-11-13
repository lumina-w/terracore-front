import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

vi.mock('@/context/auth-context', () => ({
  useAuth: vi.fn(),
}))

vi.mock('@/hooks/useRole', () => ({
  useRole: vi.fn(),
}))

// The activation form has its own tests' worth of behavior; here it only has to
// show up above the screen and hand control back.
vi.mock('@/components/shared/ActivateLicenseModal', () => ({
  ActivateLicenseModal: ({ onClose }: { onClose: () => void }) => (
    <div role="dialog" aria-label="Activar licencia">
      <button onClick={onClose}>Cancelar activación</button>
    </div>
  ),
}))

import { useAuth } from '@/context/auth-context'
import { useRole } from '@/hooks/useRole'
import { TenantInactiveScreen } from '@/components/shared/TenantInactiveScreen'
import { clearTenantInactive, markTenantInactive } from '@/lib/tenantInactive'
import { fetchWithAuth, saveTokens } from '@/services/auth'

const logout = vi.fn()

function setAuth(token: string | null) {
  vi.mocked(useAuth).mockReturnValue({
    token,
    login: vi.fn(),
    logout,
    authReady: true,
    mustChangePassword: false,
    clearMustChangePassword: vi.fn(),
    termsRequired: false,
    clearTermsRequired: vi.fn(),
  })
}

function setRole(isAdmin: boolean) {
  vi.mocked(useRole).mockReturnValue({ isAdmin } as ReturnType<typeof useRole>)
}

function renderScreen() {
  return render(
    <MemoryRouter initialEntries={['/panel']}>
      <Routes>
        <Route path="/panel" element={<div>panel</div>} />
        <Route path="/ingresar" element={<div>pantalla de ingreso</div>} />
      </Routes>
      <TenantInactiveScreen />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  clearTenantInactive()
  logout.mockReset()
  logout.mockResolvedValue(undefined)
  setAuth('tok')
  setRole(true)
})

afterEach(() => {
  clearTenantInactive()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('TenantInactiveScreen', () => {
  it('shows nothing while the account is active', () => {
    renderScreen()

    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.getByText('panel')).toBeInTheDocument()
  })

  it('explains the inactive account and offers to sign out', () => {
    renderScreen()

    act(() => markTenantInactive())

    const dialog = screen.getByRole('alertdialog', { name: 'Tu cuenta está inactiva' })
    expect(dialog).toHaveAccessibleDescription(/no podrás consultar ni registrar datos/)
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument()
  })

  it('never stacks more than one screen, however many requests fail', () => {
    renderScreen()

    act(() => {
      for (let i = 0; i < 6; i += 1) markTenantInactive()
    })

    expect(screen.getAllByRole('alertdialog')).toHaveLength(1)
  })

  it('shows nothing without a session, even with the flag set', () => {
    setAuth(null)
    renderScreen()

    act(() => markTenantInactive())

    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('signs out through the auth context and lands on the login', async () => {
    const user = userEvent.setup()
    renderScreen()
    act(() => markTenantInactive())

    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }))

    expect(logout).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('pantalla de ingreso')).toBeInTheDocument()
  })

  it('still lands on the login when the sign out fails', async () => {
    logout.mockRejectedValue(new Error('boom'))
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const user = userEvent.setup()
    renderScreen()
    act(() => markTenantInactive())

    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }))

    expect(await screen.findByText('pantalla de ingreso')).toBeInTheDocument()
    expect(logged).toHaveBeenCalledTimes(1)
  })

  it('points to the contact address the login already uses', () => {
    renderScreen()
    act(() => markTenantInactive())

    const link = screen.getByRole('link', { name: /Escribir al equipo/ })

    expect(link.getAttribute('href')).toMatch(/^mailto:contact@luminaw\.co/)
  })

  it('lets an admin enter a license code, above the screen', async () => {
    const user = userEvent.setup()
    renderScreen()
    act(() => markTenantInactive())

    await user.click(screen.getByRole('button', { name: /Ingresar código de licencia/ }))
    expect(screen.getByRole('dialog', { name: 'Activar licencia' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cancelar activación' }))
    expect(screen.queryByRole('dialog', { name: 'Activar licencia' })).toBeNull()
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
  })

  it('tells a non-admin to ask the administrator, with no license button', () => {
    setRole(false)
    renderScreen()

    act(() => markTenantInactive())

    expect(screen.queryByRole('button', { name: /Ingresar código de licencia/ })).toBeNull()
    expect(screen.getByRole('alertdialog')).toHaveAccessibleDescription(
      /persona administradora de tu cuenta/,
    )
  })

  it('goes away when the session ends', () => {
    renderScreen()
    act(() => markTenantInactive())
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()

    act(() => clearTenantInactive())

    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('appears when a request made through fetchWithAuth is refused with tenant_inactive', async () => {
    saveTokens('access-1', 'refresh-1')
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ detail: 'Tu cuenta está inactiva.', code: 'tenant_inactive' }),
          {
            status: 403,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      ),
    )
    renderScreen()
    expect(screen.queryByRole('alertdialog')).toBeNull()

    await act(async () => {
      await fetchWithAuth('/api/v1/animals/')
    })

    await waitFor(() => expect(screen.getByRole('alertdialog')).toBeInTheDocument())
  })

  it('does not appear for any other 403', async () => {
    saveTokens('access-1', 'refresh-1')
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ detail: 'No tienes permiso.', code: 'permission_denied' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    )
    renderScreen()

    await act(async () => {
      await fetchWithAuth('/api/v1/users/')
    })

    expect(screen.queryByRole('alertdialog')).toBeNull()
  })
})
