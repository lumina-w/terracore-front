import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('@/services/auth', () => ({ fetchWithAuth: vi.fn() }))
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))

import { InvitationSent } from '@/features/usuarios/usuarios-page'

describe('InvitationSent', () => {
  it('says the link lasts 7 days when the email went out', () => {
    render(
      <InvitationSent
        email="ana@finca.co"
        invitationSent
        detail="Enviamos..."
        onClose={() => {}}
      />,
    )
    expect(screen.getByText('Invitación enviada a ana@finca.co')).toBeInTheDocument()
    expect(screen.getByText('El enlace vence en 7 días.')).toBeInTheDocument()
    expect(screen.queryByText(/1 hora/)).toBeNull()
  })

  it('reports the real failure and offers to retry when the email did not go out', async () => {
    const onRetry = vi.fn().mockRejectedValueOnce(new Error('El correo no pudo enviarse.'))
    render(
      <InvitationSent
        email="ana@finca.co"
        invitationSent={false}
        detail="Usuario creado, pero no se pudo enviar el correo."
        onRetry={onRetry}
        onClose={() => {}}
      />,
    )
    expect(screen.getByText('No se pudo enviar la invitación')).toBeInTheDocument()
    expect(
      screen.getByText('Usuario creado, pero no se pudo enviar el correo.'),
    ).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Reintentar envío/ }))
    expect(await screen.findByText('El correo no pudo enviarse.')).toBeInTheDocument()
    expect(screen.queryByText('El enlace vence en 7 días.')).toBeNull()

    onRetry.mockResolvedValueOnce(undefined)
    await userEvent.click(screen.getByRole('button', { name: /Reintentar envío/ }))
    expect(await screen.findByText('Invitación enviada a ana@finca.co')).toBeInTheDocument()
    expect(screen.getByText('El enlace vence en 7 días.')).toBeInTheDocument()
  })
})
