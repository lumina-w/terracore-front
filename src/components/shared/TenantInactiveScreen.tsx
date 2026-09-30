import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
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
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="tenant-inactive-title"
        aria-describedby="tenant-inactive-desc"
        className="fixed inset-0 z-[400] flex items-center justify-center overflow-y-auto bg-background/95 backdrop-blur-sm md:p-4"
      >
        <div className="w-full max-w-[420px] bg-white p-6 text-center max-md:min-h-full max-md:max-w-none max-md:px-6 max-md:pt-16 md:rounded-[20px] md:border md:border-border md:p-8 md:shadow-[0_12px_32px_rgba(13,42,31,0.08)]">
          <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl bg-destructive-100">
            <Icon name="lock" size={26} className="text-destructive-900" />
          </div>
          <h2 id="tenant-inactive-title" className="text-xl font-bold text-foreground mb-2">
            Tu cuenta está inactiva
          </h2>
          <p id="tenant-inactive-desc" className="text-sm text-muted-foreground mb-2">
            {isAdmin
              ? 'Mientras siga así no podrás consultar ni registrar datos. Ingresa un código de licencia para reactivarla o escríbenos para recuperar el acceso.'
              : 'Mientras siga así no podrás consultar ni registrar datos. Pide a la persona administradora de tu cuenta que active una licencia, o escríbenos para recuperar el acceso.'}
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Cuando tu cuenta esté activa, vuelve a iniciar sesión.
          </p>
          <div className="flex flex-col gap-3">
            {isAdmin && (
              <Button
                variant="primary"
                size="lg"
                fullWidth
                className="h-12 rounded-xl"
                iconLeft={<Icon name="key-round" size={16} />}
                onClick={() => setActivating(true)}
              >
                Ingresar código de licencia
              </Button>
            )}
            <a
              href={SUPPORT_MAILTO}
              className="inline-flex items-center justify-center gap-2 w-full h-12 px-5 text-base font-semibold rounded-xl bg-white text-foreground border border-border cursor-pointer transition-colors duration-[120ms] hover:bg-muted focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              <Icon name="mail" size={16} />
              Escribir al equipo
            </a>
            <Button
              variant="ghost"
              size="lg"
              fullWidth
              className="h-12 rounded-xl"
              loading={loggingOut}
              iconLeft={<Icon name="log-out" size={16} />}
              onClick={handleLogout}
            >
              Cerrar sesión
            </Button>
          </div>
        </div>
      </div>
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
