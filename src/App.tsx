import React, { Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/auth-context'
import { PageLoader } from './components/shared/PageLoader'
import { ProtectedRoute } from './components/layout/ProtectedRoute'
import { PlanRoute } from './components/layout/PlanRoute'
import { OperationRoute } from './components/layout/OperationRoute'
import { AdminRoute } from './components/layout/AdminRoute'
import { PlanBlockedToast } from './components/shared/PlanBlockedToast'
import { TenantInactiveScreen } from './components/shared/TenantInactiveScreen'
import { ErrorBoundary } from './components/shared/ErrorBoundary'
import { NotFound } from './pages/NotFound'
import { useDBInit } from './hooks/useDBInit'
import { SyncProvider } from './context/SyncContext'
import { FacilityProvider } from './context/facility-context'
import { WifiOff, Loader2 } from 'lucide-react'

const LoginPage = React.lazy(() =>
  import('./features/auth/login-page').then((m) => ({ default: m.LoginPage })),
)
const DashboardPage = React.lazy(() =>
  import('./features/dashboard/dashboard-page').then((m) => ({ default: m.DashboardPage })),
)
const AnimalesPage = React.lazy(() =>
  import('./features/animales/animales-page').then((m) => ({ default: m.AnimalesPage })),
)
const CultivosPage = React.lazy(() =>
  import('./features/cultivos/cultivos-page').then((m) => ({ default: m.CultivosPage })),
)
const InsumosPage = React.lazy(() =>
  import('./features/insumos/insumos-page').then((m) => ({ default: m.InsumosPage })),
)
const HerramientasPage = React.lazy(() =>
  import('./features/herramientas/herramientas-page').then((m) => ({
    default: m.HerramientasPage,
  })),
)
const ProduccionPage = React.lazy(() =>
  import('./features/produccion/produccion-page').then((m) => ({ default: m.ProduccionPage })),
)
const SaludAnimalPage = React.lazy(() =>
  import('./features/salud-animal/salud-animal-page').then((m) => ({ default: m.SaludAnimalPage })),
)
const UsuariosPage = React.lazy(() =>
  import('./features/usuarios/usuarios-page').then((m) => ({ default: m.UsuariosPage })),
)
const ResetPasswordPage = React.lazy(() =>
  import('./features/auth/reset-password-page').then((m) => ({ default: m.ResetPasswordPage })),
)
const AcceptInvitationPage = React.lazy(() =>
  import('./features/auth/AcceptInvitationPage').then((m) => ({ default: m.AcceptInvitationPage })),
)
const ChangePasswordPage = React.lazy(() =>
  import('./features/auth/ChangePasswordPage').then((m) => ({ default: m.ChangePasswordPage })),
)
const AcceptTermsPage = React.lazy(() =>
  import('./features/auth/AcceptTermsPage').then((m) => ({ default: m.AcceptTermsPage })),
)
const NotificationPreferencesPage = React.lazy(() =>
  import('@/features/notifications/NotificationPreferencesPage').then((m) => ({
    default: m.NotificationPreferencesPage,
  })),
)
const NotificationsPage = React.lazy(() =>
  import('@/features/notifications/NotificationsPage').then((m) => ({
    default: m.NotificationsPage,
  })),
)
const FinancePage = React.lazy(() =>
  import('@/features/finance/FinancePage').then((m) => ({ default: m.FinancePage })),
)
const BillingPage = React.lazy(() =>
  import('@/features/billing/billing-page').then((m) => ({ default: m.BillingPage })),
)
const FacilitiesPage = React.lazy(() =>
  import('@/features/facilities/facilities-page').then((m) => ({ default: m.FacilitiesPage })),
)
const FacilityPermissionsPage = React.lazy(() =>
  import('@/features/facilities/facility-permissions-page').then((m) => ({
    default: m.FacilityPermissionsPage,
  })),
)

function PublicRoute({ children }: { children: React.ReactNode }) {
  const { token } = useAuth()
  return token ? <Navigate to="/panel" replace /> : <>{children}</>
}

function DBInitGate({ children }: { children: React.ReactNode }) {
  const { token, authReady } = useAuth()
  const { status } = useDBInit(!!token && authReady)

  if (status === 'offline-no-data') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center bg-background">
        <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center">
          <WifiOff size={32} strokeWidth={1.5} className="text-muted-foreground" />
        </div>
        <div className="space-y-1.5">
          <p className="text-xl font-semibold text-foreground">Sin conexión</p>
          <p className="text-sm text-muted-foreground max-w-xs leading-relaxed">
            Necesitas conectarte a internet la primera vez para configurar TerraCore en este
            dispositivo.
          </p>
        </div>
      </div>
    )
  }

  const inner = !!token && authReady ? <SyncProvider>{children}</SyncProvider> : <>{children}</>

  return (
    <>
      {status === 'seeding' && (
        <div className="fixed inset-0 z-[9999] flex flex-col items-center justify-center gap-4 bg-background/90 backdrop-blur-sm">
          <Loader2 size={40} strokeWidth={1.5} className="animate-spin text-primary" />
          <div className="space-y-1 text-center">
            <p className="text-base font-semibold text-foreground">
              Preparando TerraCore para uso offline...
            </p>
            <p className="text-sm text-muted-foreground">Esto solo ocurre la primera vez.</p>
          </div>
        </div>
      )}
      {inner}
    </>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <DBInitGate>
            <FacilityProvider>
              <Suspense fallback={<PageLoader visible={true} />}>
                <PlanBlockedToast />
                <Routes>
                  <Route path="/" element={<Navigate to="/ingresar" replace />} />
                  <Route
                    path="/ingresar"
                    element={
                      <PublicRoute>
                        <LoginPage />
                      </PublicRoute>
                    }
                  />
                  <Route
                    path="/panel"
                    element={
                      <ProtectedRoute>
                        <DashboardPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/animales"
                    element={
                      <OperationRoute requiredModule="animals">
                        <AnimalesPage />
                      </OperationRoute>
                    }
                  />
                  <Route
                    path="/cultivos"
                    element={
                      <OperationRoute requiredModule="crops">
                        <CultivosPage />
                      </OperationRoute>
                    }
                  />
                  <Route
                    path="/insumos"
                    element={
                      <ProtectedRoute>
                        <InsumosPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/herramientas"
                    element={
                      <PlanRoute requiredModule="tools">
                        <HerramientasPage />
                      </PlanRoute>
                    }
                  />
                  <Route
                    path="/produccion"
                    element={
                      <ProtectedRoute>
                        <ProduccionPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/salud-animal"
                    element={
                      <OperationRoute requiredModule="healthAnimals">
                        <SaludAnimalPage />
                      </OperationRoute>
                    }
                  />
                  <Route
                    path="/usuarios"
                    element={
                      <ProtectedRoute>
                        <AdminRoute>
                          <UsuariosPage />
                        </AdminRoute>
                      </ProtectedRoute>
                    }
                  />
                  <Route path="/reset-password" element={<ResetPasswordPage />} />
                  <Route
                    path="/cambiar-clave"
                    element={
                      <ProtectedRoute>
                        <ChangePasswordPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/aceptar-terminos"
                    element={
                      <ProtectedRoute>
                        <AcceptTermsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/aceptar-invitacion"
                    element={
                      <PublicRoute>
                        <AcceptInvitationPage />
                      </PublicRoute>
                    }
                  />
                  <Route
                    path="/actividad"
                    element={
                      <ProtectedRoute>
                        <NotificationsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/actividad/preferencias"
                    element={
                      <ProtectedRoute>
                        <NotificationPreferencesPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/finanzas"
                    element={
                      <PlanRoute requiredModule="finance">
                        <FinancePage />
                      </PlanRoute>
                    }
                  />
                  {/* No PlanRoute here: Sedes has no plan gate on the backend
                      (Semilla is entitled to 1 facility, not zero). See
                      `limits.facilities` of /billing/status/ for the actual per-plan cap,
                      enforced on the "Nueva sede" button, not on the route.
                      No AdminRoute either, and not because it was forgotten: the
                      sidebar hides Sedes, Finanzas and Suscripción from a non-admin,
                      but the backend lets every role read them (FacilityViewSet is
                      `IsAdminRole | IsSafeMethodOnly`, billing/status/ and the
                      payment list are `IsAuthenticated`, finance reads are open to
                      every role) and the three pages already hide their write
                      actions behind `isAdmin`. Closing the route would take away a
                      read the backend allows. /sedes/permisos is the admin-only one
                      (`IsAdminRole` on every method) and its page sends a non-admin
                      back to /sedes itself. */}
                  <Route
                    path="/sedes"
                    element={
                      <ProtectedRoute>
                        <FacilitiesPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/sedes/permisos"
                    element={
                      <ProtectedRoute>
                        <FacilityPermissionsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/suscripcion"
                    element={
                      <ProtectedRoute>
                        <BillingPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route path="*" element={<NotFound />} />
                </Routes>
                {/* After the routes: at the same z-index it stacks above the
                    layout's own overlays, and it is the one screen for a
                    `403 tenant_inactive` from any request in the app. */}
                <TenantInactiveScreen />
              </Suspense>
            </FacilityProvider>
          </DBInitGate>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  )
}
