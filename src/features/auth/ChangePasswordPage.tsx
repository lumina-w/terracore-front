import { AlertCircle, CheckCircle2, KeyRound, Lock } from 'lucide-react'
import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { InputGroup } from '@/components/molecules/input-group'
import { Notice } from '@/components/molecules/notice'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  CARD_BUTTON_CLASS,
  CARD_INPUT_CLASS,
  AuthShell,
  PasswordToggle,
  PwRule,
} from '@/features/auth/password-parts'
import { useConnectionGuard } from '@/hooks/useConnectionGuard'
import { PASSWORD_NEEDS_CONNECTION } from '@/components/shared/needsConnectionCopy'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { AuthError, changePassword } from '@/services/auth'
import { useAuth } from '@/context/auth-context'
import { isStrongPassword, passwordChecks, PASSWORD_PLACEHOLDER } from '@/lib/password'

export function ChangePasswordPage() {
  const navigate = useNavigate()
  const { clearMustChangePassword } = useAuth()
  const online = useOnlineStatus()
  const { blockedOffline, modal: connectionModal } = useConnectionGuard(PASSWORD_NEEDS_CONNECTION)

  const [oldPassword, setOldPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showOld, setShowOld] = useState(false)
  const [showNew, setShowNew] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  const isValid = oldPassword.length > 0 && isStrongPassword(newPassword) && newPassword === confirm

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    // A password change is never queued (the new password would wait in IndexedDB),
    // so without a connection the user is told instead of getting a generic error.
    if (blockedOffline()) return
    setError(null)
    setLoading(true)
    try {
      await changePassword(oldPassword, newPassword)
      clearMustChangePassword()
      setDone(true)
      setTimeout(() => navigate('/panel'), 2000)
    } catch (err) {
      setError(err instanceof AuthError ? err.message : 'Error inesperado.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell
      title="Cambiar contraseña"
      subtitle="Debes cambiar tu contraseña temporal antes de continuar."
      badge={
        <Badge tone="neutral" dot={false} className="border-primary-100 bg-primary-50 text-primary">
          <Lock size={14} />
          Primer ingreso
        </Badge>
      }
    >
      {done ? (
        <div className="flex flex-col items-center gap-3 py-2 text-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-success-100 text-success-foreground">
            <CheckCircle2 size={28} />
          </span>
          <p className="text-md font-semibold text-foreground">
            ¡Contraseña actualizada! Redirigiendo…
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {!online && (
            <Notice tone="info" icon={<AlertCircle size={16} className="shrink-0" />}>
              Sin conexión. Necesitas internet para cambiar tu contraseña; tus demás datos siguen
              guardados en este dispositivo.
            </Notice>
          )}
          {error && (
            <Notice tone="error" icon={<AlertCircle size={16} className="shrink-0" />}>
              {error}
            </Notice>
          )}

          <InputGroup label="Contraseña actual" required size="lg">
            <Input
              type={showOld ? 'text' : 'password'}
              placeholder="Tu contraseña actual"
              value={oldPassword}
              onChange={(e) => setOldPassword(e.target.value)}
              autoComplete="current-password"
              iconLeft={<Lock size={16} />}
              iconRight={<PasswordToggle shown={showOld} onToggle={() => setShowOld((v) => !v)} />}
              className={CARD_INPUT_CLASS}
            />
          </InputGroup>

          <div>
            <InputGroup label="Nueva contraseña" required size="lg">
              <Input
                type={showNew ? 'text' : 'password'}
                placeholder={PASSWORD_PLACEHOLDER}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                iconLeft={<Lock size={16} />}
                iconRight={
                  <PasswordToggle shown={showNew} onToggle={() => setShowNew((v) => !v)} />
                }
                className={CARD_INPUT_CLASS}
              />
            </InputGroup>
            {newPassword.length > 0 && (
              <div className="mt-2 flex flex-col gap-1">
                {passwordChecks(newPassword).map(({ rule, ok }) => (
                  <PwRule key={rule.key} ok={ok} label={rule.label} />
                ))}
              </div>
            )}
          </div>

          <InputGroup
            label="Confirmar contraseña"
            required
            size="lg"
            error={
              confirm.length > 0 && newPassword !== confirm
                ? 'Las contraseñas no coinciden.'
                : undefined
            }
          >
            <Input
              type={showConfirm ? 'text' : 'password'}
              placeholder="Repite la contraseña"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
              iconLeft={<Lock size={16} />}
              iconRight={
                <PasswordToggle shown={showConfirm} onToggle={() => setShowConfirm((v) => !v)} />
              }
              className={CARD_INPUT_CLASS}
            />
          </InputGroup>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            loading={loading}
            disabled={!isValid || loading}
            iconLeft={<KeyRound size={16} />}
            className={CARD_BUTTON_CLASS}
          >
            Cambiar contraseña
          </Button>
        </form>
      )}
      {connectionModal}
    </AuthShell>
  )
}
