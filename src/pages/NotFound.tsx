import { useNavigate } from 'react-router-dom'
import { Home, LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/auth-context'
import { logoutWarning, useNavSession } from '@/components/layout/useNavSession'

export function NotFound() {
  const navigate = useNavigate()
  const { token } = useAuth()
  const { confirmLogout, requestLogout, signOut } = useNavSession()

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-6">
      <div className="flex max-w-md flex-col items-center gap-3 text-center">
        <p className="text-8xl font-bold text-muted-foreground/20 select-none leading-none mb-3">
          404
        </p>
        <h1 className="m-0 text-2xl font-semibold text-foreground">Página no encontrada</h1>
        <p className="m-0 text-sm text-muted-foreground">
          La ruta que buscas no existe o fue movida.
        </p>
        {confirmLogout && (
          <p className="m-0 text-sm text-destructive-900" role="alert">
            {logoutWarning()} Pulsa de nuevo «Cerrar sesión» para confirmar.
          </p>
        )}
        {/* Same actions as the error screen (ErrorBoundary). */}
        <Button
          variant="primary"
          className="mt-3"
          iconLeft={<Home size={16} />}
          onClick={() => navigate('/panel')}
        >
          Ir al panel
        </Button>
        {token && (
          <Button
            variant="tertiary"
            iconLeft={<LogOut size={16} />}
            onClick={() => (confirmLogout ? signOut() : requestLogout())}
          >
            Cerrar sesión
          </Button>
        )}
      </div>
    </div>
  )
}
