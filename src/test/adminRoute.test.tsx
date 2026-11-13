import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import React from 'react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

vi.mock('@/context/auth-context', () => ({
  useAuth: vi.fn(),
}))

vi.mock('@/hooks/useRole', () => ({
  useRole: vi.fn(),
}))

import { useAuth } from '@/context/auth-context'
import { useRole } from '@/hooks/useRole'
import { ADMIN_ONLY_MSG, AdminRoute } from '@/components/layout/AdminRoute'
import { PlanBlockedToast } from '@/components/shared/PlanBlockedToast'
import { PLAN_BLOCKED_MSG } from '@/components/layout/PlanRoute'
import { OPERATION_BLOCKED_MSG } from '@/lib/operation'

function setSession(token: string | null, role: 'admin' | 'operator' | 'readonly') {
  vi.mocked(useAuth).mockReturnValue({
    token,
    login: vi.fn(),
    logout: vi.fn(),
    authReady: true,
    mustChangePassword: false,
    clearMustChangePassword: vi.fn(),
    termsRequired: false,
    clearTermsRequired: vi.fn(),
  })
  vi.mocked(useRole).mockReturnValue({ role, isAdmin: role === 'admin' } as ReturnType<
    typeof useRole
  >)
}

function LocationCapture({
  onCapture,
}: {
  onCapture: (loc: ReturnType<typeof useLocation>) => void
}) {
  const loc = useLocation()
  React.useEffect(() => {
    onCapture(loc)
  })
  return <div>panel</div>
}

function renderAt(path: string) {
  // The toast clears the state as soon as it reads it, so keep every message
  // the dashboard was ever handed rather than the last location.
  const messages: string[] = []
  render(
    <MemoryRouter initialEntries={[path]}>
      <PlanBlockedToast />
      <Routes>
        <Route
          path="/usuarios"
          element={
            <AdminRoute>
              <div>contenido de usuarios</div>
            </AdminRoute>
          }
        />
        <Route
          path="/panel"
          element={
            <LocationCapture
              onCapture={(loc) => {
                const msg = (loc.state as { planBlockedMsg?: string } | null)?.planBlockedMsg
                if (msg) messages.push(msg)
              }}
            />
          }
        />
        <Route path="/ingresar" element={<div>login</div>} />
      </Routes>
    </MemoryRouter>,
  )
  return messages
}

beforeEach(() => {
  vi.mocked(useAuth).mockReset()
  vi.mocked(useRole).mockReset()
})

describe('AdminRoute', () => {
  it('lets an admin reach the page', () => {
    setSession('tok', 'admin')

    renderAt('/usuarios')

    expect(screen.getByText('contenido de usuarios')).toBeInTheDocument()
    expect(screen.queryByText('panel')).toBeNull()
  })

  it.each(['operator', 'readonly'] as const)(
    'sends a %s to the dashboard when they type the url',
    (role) => {
      setSession('tok', role)

      const messages = renderAt('/usuarios')

      expect(screen.getByText('panel')).toBeInTheDocument()
      expect(screen.queryByText('contenido de usuarios')).toBeNull()
      expect(messages[0]).toBe(ADMIN_ONLY_MSG)
    },
  )

  it('says why, in the toast every guard shares', async () => {
    setSession('tok', 'operator')

    renderAt('/usuarios')

    expect(await screen.findByRole('alert')).toHaveTextContent(ADMIN_ONLY_MSG)
  })

  it('does not tell the user to upgrade or to change the operation type', () => {
    // The way out is asking an admin: no plan and no operation type unlocks it.
    expect(ADMIN_ONLY_MSG).not.toBe(PLAN_BLOCKED_MSG)
    expect(ADMIN_ONLY_MSG).not.toBe(OPERATION_BLOCKED_MSG)
    expect(ADMIN_ONLY_MSG).toMatch(/administradores/)
  })

  it('sends someone with no session to log in before judging the role', () => {
    setSession(null, 'readonly')

    renderAt('/usuarios')

    expect(screen.getByText('login')).toBeInTheDocument()
  })
})
