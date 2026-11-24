import { useState, type ReactNode } from 'react'
import { TriangleAlert } from 'lucide-react'
import { StatusScreen } from '@/components/molecules/status-screen'
import { Emphasis } from '@/components/molecules/screen-header'
import { TextAction } from '@/components/ui/text-action'
import { Icon } from '@/components/ui/icon'
import { Button } from '@/components/ui/button'
import { logoutUser } from '@/services/auth'

const SUPPORT_URL = 'https://www.terracoreapp.co/soporte/'

interface ErrorScreenProps {
  message?: ReactNode
  onRetry?: () => void
  onSignOut?: () => void | Promise<void>
  signingOut?: boolean
  children?: ReactNode
  /** The error boundary replaces the whole app; data-load errors stay in its layout. */
  contained?: boolean
}

/**
 * What a screen shows when its data could not be loaded: the same "Algo salió mal"
 * screen as the `ErrorBoundary`, kept inside the app layout so the menu stays usable.
 */
export function ErrorScreen({
  message,
  onRetry,
  onSignOut,
  signingOut = false,
  children,
  contained = true,
}: ErrorScreenProps) {
  const [isSigningOut, setIsSigningOut] = useState(false)
  const leave = async () => {
    setIsSigningOut(true)
    try {
      if (onSignOut) await onSignOut()
      else await logoutUser()
    } catch (error) {
      console.error('[TerraCore] could not sign out cleanly:', error)
    } finally {
      if (!onSignOut) window.location.href = '/ingresar'
      setIsSigningOut(false)
    }
  }

  return (
    <StatusScreen
      contained={contained}
      icon={<TriangleAlert size={26} strokeWidth={1.75} aria-hidden="true" />}
      title="Algo salió mal"
      description={
        <>
          <Emphasis>No se pudieron cargar los datos de esta pantalla.</Emphasis>{' '}
          {message ?? 'Revisa tu conexión e intenta de nuevo.'}
        </>
      }
      actions={
        <>
          <Button
            variant="tertiary"
            iconLeft={<Icon name="log-out" size={16} />}
            disabled={signingOut || isSigningOut}
            onClick={() => void leave()}
          >
            Cerrar sesión
          </Button>
          <Button
            variant="outline"
            iconLeft={<Icon name="house" size={16} />}
            onClick={() => {
              window.location.href = '/panel'
            }}
          >
            Ir al panel
          </Button>
          <Button
            variant="primary"
            iconLeft={<Icon name="refresh-cw" size={16} />}
            onClick={onRetry ?? (() => window.location.reload())}
          >
            {onRetry ? 'Reintentar' : 'Recargar'}
          </Button>
        </>
      }
    >
      <p className="m-0">
        ¿Sigue pasando? <TextAction href={SUPPORT_URL}>Contacta a soporte de TerraCore</TextAction>
      </p>
      {children}
    </StatusScreen>
  )
}
