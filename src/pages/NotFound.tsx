import { useNavigate } from 'react-router-dom'
import { Home, LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/molecules/notice'
import { StatusScreen } from '@/components/molecules/status-screen'
import { useAuth } from '@/context/auth-context'
import { logoutWarning, useNavSession } from '@/components/layout/useNavSession'
import { canSealSession } from '@/lib/offlineVault'

export function NotFound() {
  const navigate = useNavigate()
  const { token } = useAuth()
  const { confirmLogout, requestLogout, signOut } = useNavSession()

  return (
    <StatusScreen
      code="404"
      title="Página no encontrada"
      description="La ruta que buscas no existe o fue movida."
      actions={
        <>
          {token && (
            <Button
              variant="tertiary"
              iconLeft={<LogOut size={16} />}
              // A password session keeps its data on sign out (nothing to warn about); the
              // wipe for a shared device is offered by the menus.
              onClick={() => (confirmLogout || canSealSession() ? signOut() : requestLogout())}
            >
              Cerrar sesión
            </Button>
          )}
          <Button
            variant="primary"
            iconLeft={<Home size={16} />}
            onClick={() => navigate('/panel')}
          >
            Ir al panel
          </Button>
        </>
      }
    >
      {confirmLogout && (
        <Notice tone="error" role="alert">
          {logoutWarning()} Pulsa de nuevo «Cerrar sesión» para confirmar.
        </Notice>
      )}
    </StatusScreen>
  )
}
