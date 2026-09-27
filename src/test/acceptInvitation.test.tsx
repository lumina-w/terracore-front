import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { AcceptInvitationPage } from '@/features/auth/AcceptInvitationPage'

function ShowLocation() {
  const { pathname, search } = useLocation()
  return <p>{`${pathname}${search}`}</p>
}

describe('/aceptar-invitacion', () => {
  it('forwards to the reset-password flow with the same token', () => {
    render(
      <MemoryRouter initialEntries={['/aceptar-invitacion?token=abc123']}>
        <Routes>
          <Route path="/aceptar-invitacion" element={<AcceptInvitationPage />} />
          <Route path="/reset-password" element={<ShowLocation />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByText('/reset-password?token=abc123')).toBeInTheDocument()
  })
})
