import React from 'react'
import { ChevronDown, Home, LogOut, RefreshCw, TriangleAlert } from 'lucide-react'
import { Collapse } from '@/components/molecules/collapse'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { logoutWarning } from '@/components/layout/useNavSession'
import { logoutUser } from '@/services/auth'
import { pendingCount } from '@/lib/localData'

interface State {
  error: Error | null
  confirmLogout: boolean
  signingOut: boolean
  showDetail: boolean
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
    hint: 'Recarga la página o vuelve al panel. Si se repite, envía a soporte el detalle de abajo.',
  }
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { error: null, confirmLogout: false, signingOut: false, showDetail: false }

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

  // Signing out wipes the offline data: with unsynced changes or no connection,
  // ask once first, as the menus do.
  private requestLogout = async () => {
    if (this.state.confirmLogout) return this.signOut()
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
    const { error, confirmLogout, signingOut, showDetail } = this.state
    if (!error) return this.props.children
    const { title, hint } = describeError(error)
    const detail = [error.name, error.message].filter(Boolean).join(': ') || String(error)

    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-6">
        <div className="flex w-full max-w-md flex-col items-center gap-3 text-center">
          <span className="flex size-12 items-center justify-center rounded-pill bg-destructive-100 text-destructive-900">
            <TriangleAlert size={22} strokeWidth={1.75} aria-hidden="true" />
          </span>
          <h1 className="m-0 text-lg font-bold text-foreground">Algo salió mal</h1>
          <p className="m-0 text-md font-semibold text-foreground">{title}</p>
          <p className="m-0 text-md leading-[1.55] text-muted-foreground">{hint}</p>
          <div className="w-full rounded-lg border border-border bg-white px-3 py-2 text-left">
            <button
              type="button"
              aria-expanded={showDetail}
              onClick={() => this.setState({ showDetail: !showDetail })}
              className="flex w-full cursor-pointer items-center justify-between gap-2 text-sm font-semibold text-foreground"
            >
              Detalle del error
              <ChevronDown
                size={16}
                aria-hidden="true"
                className={cn(
                  'shrink-0 text-muted-foreground transition-transform duration-300',
                  showDetail && 'rotate-180',
                )}
              />
            </button>
            <Collapse open={showDetail}>
              <p
                className="m-0 mt-2 text-sm break-words text-destructive-900"
                data-testid="error-detail"
              >
                {detail}
              </p>
              {error.stack && (
                <pre className="m-0 mt-2 max-h-40 overflow-auto text-2xs whitespace-pre-wrap text-muted-foreground">
                  {error.stack}
                </pre>
              )}
            </Collapse>
          </div>
          {confirmLogout && (
            <p className="m-0 text-sm text-destructive-900" role="alert">
              {logoutWarning()} Pulsa de nuevo «Cerrar sesión» para confirmar.
            </p>
          )}
          <div className="mt-2 flex flex-wrap justify-center gap-2.5">
            <Button
              variant="outline"
              className="text-primary"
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
          </div>
          <Button
            variant="tertiary"
            iconLeft={<LogOut size={16} />}
            disabled={signingOut}
            onClick={this.requestLogout}
          >
            Cerrar sesión
          </Button>
        </div>
      </div>
    )
  }
}
