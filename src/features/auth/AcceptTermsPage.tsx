import { AlertCircle, ArrowRight, LogOut, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { DialogCard } from '@/components/molecules/dialog-card'
import { Notice } from '@/components/molecules/notice'
import { ScreenHeader } from '@/components/molecules/screen-header'
import { Button } from '@/components/ui/button'
import { CancelButton } from '@/components/ui/action-buttons'
import { Checkbox } from '@/components/ui/checkbox'
import { logoutWarning, useNavSession } from '@/components/layout/useNavSession'
import { useAuth } from '@/context/auth-context'
import { AuthLayout } from '@/features/auth/auth-layout'
import { CARD_BUTTON_CLASS } from '@/features/auth/password-parts'
import { TermsLabel } from '@/features/auth/terms-label'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { TERMS_REQUIRED_MESSAGE } from '@/lib/terms'
import { AuthError, acceptTerms } from '@/services/auth'

/**
 * The screen an account with no acceptance of the Términos stored gets when it comes in
 * (`ProtectedRoute`): every account older than the rule, and a user invited by an administrator
 * on first entry. One checkbox, "Continuar" and a way out.
 *
 * It never needs a connection: offline the acceptance is queued (`lib/pendingActions.ts`) and
 * the user goes on working, so learning about the requirement and then losing the connection
 * does not lock anyone out.
 */
export function AcceptTermsPage() {
  const navigate = useNavigate()
  const { termsRequired, clearTermsRequired } = useAuth()
  const online = useOnlineStatus()
  const { confirmLogout, cancelLogout, requestLogout, signOut } = useNavSession()
  const [accepted, setAccepted] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Nothing to accept (already given, or the address was typed by hand): back to the app.
  if (!termsRequired) return <Navigate to="/panel" replace />

  const handleContinue = async () => {
    if (!accepted) {
      setError(TERMS_REQUIRED_MESSAGE)
      return
    }
    setError(null)
    setLoading(true)
    try {
      await acceptTerms()
      clearTermsRequired()
      navigate('/panel', { replace: true })
    } catch (err) {
      setError(err instanceof AuthError ? err.message : 'Error inesperado. Intenta de nuevo.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthLayout
      overlay={
        confirmLogout ? (
          <DialogCard
            icon="triangle-alert"
            tone="warning"
            title="¿Cerrar sesión?"
            description={logoutWarning()}
            ariaLabel="Confirmar cierre de sesión"
            footer={
              <>
                <CancelButton onClick={cancelLogout} />
                <Button
                  variant="danger-solid"
                  iconLeft={<LogOut size={16} />}
                  onClick={() => void signOut()}
                >
                  Cerrar sesión
                </Button>
              </>
            }
          />
        ) : undefined
      }
    >
      <div className="animate-tc-fade-up">
        <ScreenHeader
          align="center"
          icon={<ShieldCheck size={22} />}
          title="Términos y Política de privacidad"
          subtitle="Para seguir usando TerraCore necesitamos que los aceptes. Solo te lo pedimos una vez."
        />
        <div className="flex flex-col gap-4">
          {!online && (
            <Notice tone="info" icon={<AlertCircle size={16} className="shrink-0" />}>
              Sin conexión. Puedes aceptar ahora y seguir trabajando: lo registramos cuando vuelva
              internet.
            </Notice>
          )}
          {error && (
            <Notice tone="error" icon={<AlertCircle size={16} className="shrink-0" />}>
              {error}
            </Notice>
          )}

          <Checkbox
            checked={accepted}
            onCheckedChange={(value) => {
              setAccepted(value)
              if (value) setError(null)
            }}
            label={<TermsLabel />}
          />

          <Button
            variant="primary"
            size="lg"
            fullWidth
            loading={loading}
            disabled={!accepted || loading}
            iconLeft={<ArrowRight size={16} />}
            className={CARD_BUTTON_CLASS}
            onClick={handleContinue}
          >
            Continuar
          </Button>
          <Button
            variant="danger"
            size="lg"
            fullWidth
            iconLeft={<LogOut size={16} />}
            className={CARD_BUTTON_CLASS}
            onClick={() => void requestLogout()}
          >
            Cerrar sesión
          </Button>
        </div>
      </div>
    </AuthLayout>
  )
}
