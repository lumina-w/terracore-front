import React, { Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/auth-context';
import { PageLoader } from './components/shared/PageLoader';
import { PlanRoute } from './components/layout/PlanRoute';
import { PlanBlockedToast } from './components/shared/PlanBlockedToast';
import { ErrorBoundary } from './components/shared/ErrorBoundary';
import { NotFound } from './pages/NotFound';

const LoginPage        = React.lazy(() => import('./features/auth/login-page').then(m => ({ default: m.LoginPage })));
const DashboardPage    = React.lazy(() => import('./features/dashboard/dashboard-page').then(m => ({ default: m.DashboardPage })));
const AnimalesPage     = React.lazy(() => import('./features/animales/animales-page').then(m => ({ default: m.AnimalesPage })));
const InsumosPage      = React.lazy(() => import('./features/insumos/insumos-page').then(m => ({ default: m.InsumosPage })));
const HerramientasPage = React.lazy(() => import('./features/herramientas/herramientas-page').then(m => ({ default: m.HerramientasPage })));
const ProduccionPage   = React.lazy(() => import('./features/produccion/produccion-page').then(m => ({ default: m.ProduccionPage })));
const SaludAnimalPage  = React.lazy(() => import('./features/salud-animal/salud-animal-page').then(m => ({ default: m.SaludAnimalPage })));
const UsuariosPage     = React.lazy(() => import('./features/usuarios/usuarios-page').then(m => ({ default: m.UsuariosPage })));
const ResetPasswordPage       = React.lazy(() => import('./features/auth/reset-password-page').then(m => ({ default: m.ResetPasswordPage })));
const AcceptInvitationPage    = React.lazy(() => import('./features/auth/AcceptInvitationPage').then(m => ({ default: m.AcceptInvitationPage })));
const ChangePasswordPage      = React.lazy(() => import('./features/auth/ChangePasswordPage').then(m => ({ default: m.ChangePasswordPage })));
const NotificationsPage = React.lazy(() => import('@/features/notifications/NotificationsPage').then(m => ({ default: m.NotificationsPage })));
const FinancePage      = React.lazy(() => import('@/features/finance/FinancePage').then(m => ({ default: m.FinancePage })));
const BillingPage      = React.lazy(() => import('@/features/billing/billing-page').then(m => ({ default: m.BillingPage })));

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { token, authReady, mustChangePassword } = useAuth();
  const location = useLocation();
  if (!token) return <Navigate to="/login" replace />;
  if (!authReady) return <PageLoader visible={true} />;
  if (mustChangePassword && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }
  return <>{children}</>;
}

function PublicRoute({ children }: { children: React.ReactNode }) {
  const { token } = useAuth();
  return token ? <Navigate to="/dashboard" replace /> : <>{children}</>;
}

export default function App() {
  return (
    <ErrorBoundary>
    <BrowserRouter>
      <AuthProvider>
        <Suspense fallback={<PageLoader visible={true} />}>
          <PlanBlockedToast />
          <Routes>
            <Route path="/" element={<Navigate to="/login" replace />} />
            <Route
              path="/login"
              element={
                <PublicRoute>
                  <LoginPage />
                </PublicRoute>
              }
            />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <DashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/animales"
              element={
                <ProtectedRoute>
                  <AnimalesPage />
                </ProtectedRoute>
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
                <ProtectedRoute>
                  <SaludAnimalPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/usuarios"
              element={
                <ProtectedRoute>
                  <UsuariosPage />
                </ProtectedRoute>
              }
            />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route
              path="/change-password"
              element={
                <ProtectedRoute>
                  <ChangePasswordPage />
                </ProtectedRoute>
              }
            />
            <Route path="/accept-invitation" element={<PublicRoute><AcceptInvitationPage /></PublicRoute>} />
            <Route
              path="/activity"
              element={
                <ProtectedRoute>
                  <NotificationsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/finance"
              element={
                <PlanRoute requiredModule="finance">
                  <FinancePage />
                </PlanRoute>
              }
            />
            <Route
              path="/billing"
              element={
                <ProtectedRoute>
                  <BillingPage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
    </ErrorBoundary>
  );
}
