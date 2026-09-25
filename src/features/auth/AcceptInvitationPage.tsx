import { Navigate, useLocation } from 'react-router-dom'

/**
 * `/aceptar-invitacion` used to post to `auth/accept-invitation/`, an endpoint
 * the backend never had. An invited user creates their password with the same
 * token and endpoint as a password reset: the invitation email already links
 * to `/reset-password?token=...` (built in `accounts/services.py`), and
 * `auth/reset-password/` clears `must_change_password` once the password is
 * set. This route only forwards any link that still points here, token
 * included, to that page.
 */
export function AcceptInvitationPage() {
  const { search } = useLocation()
  return <Navigate to={`/reset-password${search}`} replace />
}
