import React, { Suspense } from 'react'
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from '@/context/auth-context'
import { PageLoader } from '@/components/shared/PageLoader'
import { StatusScreen } from '@/components/molecules/status-screen'
import { AppLayout } from '@/components/layout/AppLayout'
import { ProtectedRoute } from '@/components/layout/ProtectedRoute'
import { PlanRoute } from '@/components/layout/PlanRoute'
import { OperationRoute } from '@/components/layout/OperationRoute'
import { AdminRoute } from '@/components/layout/AdminRoute'
import { PlanBlockedToast } from '@/components/shared/PlanBlockedToast'
import { TenantInactiveScreen } from '@/components/shared/TenantInactiveScreen'
import { ErrorBoundary } from '@/components/shared/ErrorBoundary'
import { NotFound } from '@/pages/NotFound'
import { useDBInit } from '@/hooks/useDBInit'
import { SyncProvider } from '@/context/SyncContext'
import { FacilityProvider } from '@/context/facility-context'
import { WifiOff, Loader2 } from 'lucide-react'

// Semilla sees Herramientas with a lock instead of losing it from the menu.
const TOOLS_LOCKED = {
  title: 'Herramientas es parte de Profesional',
  description:
    'Lleva el inventario de tus equipos y herramientas, su valor y el costo de cada mantenimiento, que entra en tu estado de resultados.',
  activeNav: 'herramientas',
}

const LoginPage = React.lazy(() =>
  import('@/features/auth/login-page').then((m) => ({ default: m.LoginPage })),
)
const DashboardPage = React.lazy(() =>
  import('@/features/dashboard/dashboard-page').then((m) => ({ default: m.DashboardPage })),
)
const AnimalesPage = React.lazy(() =>
  import('@/features/animales/animales-page').then((m) => ({ default: m.AnimalesPage })),
)
const CultivosPage = React.lazy(() =>
  import('@/features/cultivos/cultivos-page').then((m) => ({ default: m.CultivosPage })),
)
const InsumosPage = React.lazy(() =>
  import('@/features/insumos/insumos-page').then((m) => ({ default: m.InsumosPage })),
)
const HerramientasPage = React.lazy(() =>
  import('@/features/herramientas/herramientas-page').then((m) => ({
    default: m.HerramientasPage,
  })),
)
const ProduccionPage = React.lazy(() =>
  import('@/features/produccion/produccion-page').then((m) => ({ default: m.ProduccionPage })),
)
const SaludAnimalPage = React.lazy(() =>
  import('@/features/salud-animal/salud-animal-page').then((m) => ({ default: m.SaludAnimalPage })),
)
const UsuariosPage = React.lazy(() =>
  import('@/features/usuarios/usuarios-page').then((m) => ({ default: m.UsuariosPage })),
)
const ResetPasswordPage = React.lazy(() =>
  import('@/features/auth/reset-password-page').then((m) => ({ default: m.ResetPasswordPage })),
)
const AcceptInvitationPage = React.lazy(() =>
  import('@/features/auth/AcceptInvitationPage').then((m) => ({ default: m.AcceptInvitationPage })),
)
const ChangePasswordPage = React.lazy(() =>
  import('@/features/auth/ChangePasswordPage').then((m) => ({ default: m.ChangePasswordPage })),
)
const AcceptTermsPage = React.lazy(() =>
  import('@/features/auth/AcceptTermsPage').then((m) => ({ default: m.AcceptTermsPage })),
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

function PublicRoute({ children }: { children: React.ReactNode }) {
  const { token } = useAuth()
  return token ? <Navigate to="/panel" replace /> : <>{children}</>
}

function DBInitGate({ children }: { children: React.ReactNode }) {
  const { token, authReady } = useAuth()
  const { status } = useDBInit(!!token && authReady)

  if (status === 'offline-no-data') {
    return (
      <StatusScreen
        icon={<WifiOff size={28} strokeWidth={1.5} />}
        tone="neutral"
        title="Sin conexión"
        description="Necesitas conectarte a internet la primera vez para configurar TerraCore en este dispositivo."
      />
    )
  }

  const inner = !!token && authReady ? <SyncProvider>{children}</SyncProvider> : <>{children}</>

  return (
    <>
      {status === 'seeding' && (
        <StatusScreen
          blocking
          icon={<Loader2 size={28} strokeWidth={1.5} className="animate-spin" />}
          tone="brand"
          title="Preparando TerraCore para usarlo sin conexión..."
          description="Esto solo ocurre la primera vez."
        />
      )}
      {inner}
    </>
  )
}

function AuthenticatedShell() {
  const { token } = useAuth()
  if (!token) return <Navigate to="/ingresar" replace />
  return (
    <AppLayout>
      <ProtectedRoute inline>
        <Suspense fallback={<PageLoader visible={true} inline />}>
          <Outlet />
        </Suspense>
      </ProtectedRoute>
    </AppLayout>
  )
}

function PublicLazy({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<PageLoader visible={true} />}>{children}</Suspense>
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <DBInitGate>
            <FacilityProvider>
              <PlanBlockedToast />
              <Routes>
                <Route path="/" element={<Navigate to="/ingresar" replace />} />
                <Route
                  path="/ingresar"
                  element={
                    <PublicLazy>
                      <PublicRoute>
                        <LoginPage />
                      </PublicRoute>
                    </PublicLazy>
                  }
                />
                <Route element={<AuthenticatedShell />}>
                  <Route path="/panel" element={<DashboardPage />} />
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
                  <Route path="/insumos" element={<InsumosPage />} />
                  <Route
                    path="/herramientas"
                    element={
                      <PlanRoute requiredModule="tools" locked={TOOLS_LOCKED}>
                        <HerramientasPage />
                      </PlanRoute>
                    }
                  />
                  <Route path="/produccion" element={<ProduccionPage />} />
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
                      <AdminRoute>
                        <UsuariosPage />
                      </AdminRoute>
                    }
                  />
                  <Route path="/actividad" element={<NotificationsPage />} />
                  <Route
                    path="/actividad/preferencias"
                    element={<Navigate to="/actividad?preferencias=1" replace />}
                  />
                  <Route
                    path="/finanzas"
                    element={
                      <PlanRoute requiredModule="finance">
                        <FinancePage />
                      </PlanRoute>
                    }
                  />
                  <Route path="/sedes" element={<FacilitiesPage />} />
                  <Route
                    path="/sedes/permisos"
                    element={<Navigate to="/sedes?accesos=1" replace />}
                  />
                  <Route path="/suscripcion" element={<BillingPage />} />
                </Route>
                <Route
                  path="/reset-password"
                  element={
                    <PublicLazy>
                      <ResetPasswordPage />
                    </PublicLazy>
                  }
                />
                <Route
                  path="/cambiar-clave"
                  element={
                    <PublicLazy>
                      <ProtectedRoute>
                        <ChangePasswordPage />
                      </ProtectedRoute>
                    </PublicLazy>
                  }
                />
                <Route
                  path="/aceptar-terminos"
                  element={
                    <PublicLazy>
                      <ProtectedRoute>
                        <AcceptTermsPage />
                      </ProtectedRoute>
                    </PublicLazy>
                  }
                />
                <Route
                  path="/aceptar-invitacion"
                  element={
                    <PublicLazy>
                      <PublicRoute>
                        <AcceptInvitationPage />
                      </PublicRoute>
                    </PublicLazy>
                  }
                />
                <Route path="*" element={<NotFound />} />
              </Routes>
              {/* After the routes: at the same z-index it stacks above the
                    layout's own overlays, and it is the one screen for a
                    `403 tenant_inactive` from any request in the app. */}
              <TenantInactiveScreen />
            </FacilityProvider>
          </DBInitGate>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  )
}
