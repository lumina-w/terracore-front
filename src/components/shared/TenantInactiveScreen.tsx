import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { StatusScreen } from '@/components/molecules/status-screen'
import { Icon } from '@/components/ui/icon'
import { ActivateLicenseModal } from '@/components/shared/ActivateLicenseModal'
import { useAuth } from '@/context/auth-context'
import { useRole } from '@/hooks/useRole'
import { useTenantInactive } from '@/hooks/useTenantInactive'

// The address the login screen already gives as the way to reach the team.
const SUPPORT_MAILTO = 'mailto:contact@luminaw.co?subject=Cuenta%20inactiva%20en%20TerraCore'

/**
 * Explains a `403 tenant_inactive` in one place. Mounted once, above the routes:
 * `fetchWithAuth` flips a flag when the backend refuses the account, and every
 * screen that was about to show its own generic error sits behind this one
 * instead. There is one flag, so a burst of failing requests shows one screen.
 *
 * The way out is what the backend allows an inactive account to do: activate a
 * license (admins only, `billing/activate/`), write to the team, or sign out.
 * It has no close button on purpose: nothing behind it can load.
 */
export function TenantInactiveScreen() {
  const { token } = useAuth()
  const inactive = useTenantInactive()

  if (!token || !inactive) return null
  return <TenantInactiveDialog />
}

function TenantInactiveDialog() {
  const { logout } = useAuth()
  const { isAdmin } = useRole()
  const navigate = useNavigate()
  const [loggingOut, setLoggingOut] = useState(false)
  const [activating, setActivating] = useState(false)

  async function handleLogout() {
    setLoggingOut(true)
    try {
      await logout()
    } catch (err) {
      console.error('[TerraCore] could not sign out from the inactive account screen:', err)
    } finally {
      navigate('/ingresar', { replace: true })
    }
  }

  return (
    <>
      <StatusScreen
        blocking
        titleId="tenant-inactive-title"
        descriptionId="tenant-inactive-desc"
        icon={<Icon name="lock" size={26} />}
        title="Tu cuenta está inactiva"
        description={
          isAdmin
            ? 'Mientras siga así no podrás consultar ni registrar datos. Ingresa un código de licencia para reactivarla o escríbenos para recuperar el acceso.'
            : 'Mientras siga así no podrás consultar ni registrar datos. Pide a la persona administradora de tu cuenta que active una licencia, o escríbenos para recuperar el acceso.'
        }
        actions={
          <>
            <Button
              variant="tertiary"
              loading={loggingOut}
              iconLeft={<Icon name="log-out" size={16} />}
              onClick={handleLogout}
            >
              Cerrar sesión
            </Button>
            <Button
              href={SUPPORT_MAILTO}
              variant="outline"
              iconLeft={<Icon name="mail" size={16} />}
            >
              Escribir al equipo
            </Button>
            {isAdmin && (
              <Button
                variant="primary"
                iconLeft={<Icon name="key-round" size={16} />}
                onClick={() => setActivating(true)}
              >
                Ingresar código de licencia
              </Button>
            )}
          </>
        }
      >
        <p className="m-0">Cuando tu cuenta esté activa, vuelve a iniciar sesión.</p>
      </StatusScreen>
      {/* After the screen in the DOM, so it stacks above it at the same z-index. */}
      {activating && (
        <ActivateLicenseModal
          onClose={() => setActivating(false)}
          onSuccess={() => window.location.reload()}
        />
      )}
    </>
  )
}
