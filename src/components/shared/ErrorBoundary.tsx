import { Notice } from '@/components/molecules/notice'
import { Emphasis } from '@/components/molecules/screen-header'
import { StatusScreen } from '@/components/molecules/status-screen'
import { TextAction } from '@/components/ui/text-action'
import React from 'react'
import { Home, LogOut, RefreshCw, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { logoutWarning } from '@/components/layout/useNavSession'
import { logoutUser } from '@/services/auth'
import { canSealSession } from '@/lib/offlineVault'
import { pendingCount } from '@/lib/localData'

const SUPPORT_URL = 'https://www.terracoreapp.co/soporte/'

interface State {
  error: Error | null
  confirmLogout: boolean
  signingOut: boolean
}

/** What the user is told about the error: what happened and what to try. */
function describeError(error: Error): { title: string; hint: string } {
  const text = `${error.name} ${error.message}`
  if (
    /ChunkLoadError|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(
      text,
    )
  )
    return {
      title: 'No se pudo cargar esta pantalla',
      hint: navigator.onLine
        ? 'Puede que haya una versión nueva de TerraCore. Recarga la página para obtenerla.'
        : 'Estás sin conexión y esta pantalla aún no está guardada en el dispositivo. Conéctate y recarga.',
    }
  if (/QuotaExceeded|DatabaseClosed|IndexedDB|Dexie/i.test(text))
    return {
      title: 'Falló el almacenamiento del dispositivo',
      hint: 'El navegador no dejó leer o guardar los datos sin conexión. Libera espacio o recarga la página.',
    }
  return {
    title: 'Esta pantalla tuvo un error inesperado',
    hint: 'Recarga la página o vuelve al panel.',
  }
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { error: null, confirmLogout: false, signingOut: false }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack)
  }

  private signOut = async () => {
    this.setState({ signingOut: true })
    try {
      await logoutUser()
    } catch (err) {
      console.error('[TerraCore] could not sign out cleanly:', err)
    } finally {
      window.location.href = '/ingresar'
    }
  }

  // Signing out of a Google session wipes the offline data: with unsynced changes or no
  // connection, ask once first, as the menus do. A password session keeps it.
  private requestLogout = async () => {
    if (this.state.confirmLogout || canSealSession()) return this.signOut()
    let pending: number
    try {
      pending = await pendingCount()
    } catch {
      pending = 0
    }
    if (!navigator.onLine || pending > 0) this.setState({ confirmLogout: true })
    else await this.signOut()
  }

  render() {
    const { error, confirmLogout, signingOut } = this.state
    if (!error) return this.props.children
    const { title, hint } = describeError(error)

    return (
      <StatusScreen
        icon={<TriangleAlert size={26} strokeWidth={1.75} aria-hidden="true" />}
        title="Algo salió mal"
        description={
          <>
            <Emphasis>{title}</Emphasis> {hint}
          </>
        }
        actions={
          <>
            <Button
              variant="tertiary"
              iconLeft={<LogOut size={16} />}
              disabled={signingOut}
              onClick={this.requestLogout}
            >
              Cerrar sesión
            </Button>
            <Button
              variant="outline"
              iconLeft={<RefreshCw size={16} />}
              onClick={() => window.location.reload()}
            >
              Recargar
            </Button>
            <Button
              variant="primary"
              iconLeft={<Home size={16} />}
              onClick={() => {
                window.location.href = '/panel'
              }}
            >
              Ir al panel
            </Button>
          </>
        }
      >
        <p className="m-0">
          ¿Sigue pasando?{' '}
          <TextAction href={SUPPORT_URL}>Contacta a soporte de TerraCore</TextAction>
        </p>
        {confirmLogout && (
          <Notice tone="error" role="alert">
            {logoutWarning()} Pulsa de nuevo «Cerrar sesión» para confirmar.
          </Notice>
        )}
      </StatusScreen>
    )
  }
}
