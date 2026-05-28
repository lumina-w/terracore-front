import { Link } from 'react-router-dom';

export function NotFound() {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-6">
      <div className="text-center max-w-md">
        <p className="text-8xl font-bold text-muted-foreground/20 select-none leading-none mb-6">
          404
        </p>
        <h1 className="text-2xl font-semibold text-foreground mb-2">
          Página no encontrada
        </h1>
        <p className="text-sm text-muted-foreground mb-8">
          La ruta que buscas no existe o fue movida.
        </p>
        <Link
          to="/dashboard"
          className="inline-flex items-center gap-2 bg-primary text-primary-foreground px-4 py-2 rounded-lg text-sm font-medium hover:bg-primary/90 transition-colors"
        >
          Volver al Dashboard
        </Link>
      </div>
    </div>
  );
}
