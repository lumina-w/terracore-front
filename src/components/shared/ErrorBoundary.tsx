import React from 'react'
import { Home, RefreshCw, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface State {
  hasError: boolean
  error: Error | null
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, error: null }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack)
  }

  render() {
    if (!this.state.hasError) return this.props.children

    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-6">
        <div className="flex max-w-md flex-col items-center gap-3 text-center">
          <span className="flex size-12 items-center justify-center rounded-pill bg-destructive-100 text-destructive-900">
            <TriangleAlert size={22} strokeWidth={1.75} aria-hidden="true" />
          </span>
          <h1 className="m-0 text-lg font-bold text-foreground">Algo salió mal</h1>
          <p className="m-0 mb-4 text-md leading-[1.55] text-muted-foreground">
            Ocurrió un error inesperado. Puedes recargar la página o volver al inicio.
          </p>
          <div className="flex flex-wrap justify-center gap-2.5">
            <Button iconLeft={<RefreshCw size={16} />} onClick={() => window.location.reload()}>
              Recargar
            </Button>
            <a
              href="/panel"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-border bg-white px-4 text-md font-semibold whitespace-nowrap text-foreground transition-colors hover:bg-muted max-md:min-h-12"
            >
              <Home size={16} />
              Ir al Dashboard
            </a>
          </div>
        </div>
      </div>
    )
  }
}
