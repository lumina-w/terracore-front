import { CheckCircle2, KeyRound, Lock } from 'lucide-react'
import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { InputGroup } from '@/components/molecules/input-group'
import { Notice } from '@/components/molecules/notice'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScreenHeader } from '@/components/molecules/screen-header'
import { PasswordToggle } from '@/components/ui/password-toggle'
import { AuthLayout } from '@/features/auth/auth-layout'
import { useConnectionGuard } from '@/hooks/useConnectionGuard'
import { PASSWORD_NEEDS_CONNECTION } from '@/components/shared/needsConnectionCopy'
import { AuthError, changePassword } from '@/services/auth'
import { useAuth } from '@/context/auth-context'
import { isStrongPassword, passwordChecks, PASSWORD_PLACEHOLDER } from '@/lib/password'

export function ChangePasswordPage() {
  const navigate = useNavigate()
  const { clearMustChangePassword } = useAuth()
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
    <AuthLayout>
      {done ? (
        <ScreenHeader
          align="center"
          icon={<CheckCircle2 size={22} />}
          title="¡Contraseña actualizada!"
          subtitle="Redirigiendo…"
        />
      ) : (
        <ScreenHeader
          as="h1"
          align="center"
          icon={<KeyRound size={22} />}
          badge={
            <Badge tone="brand" dot={false}>
              <Lock size={14} />
              Primer ingreso
            </Badge>
          }
          title="Cambiar contraseña"
          subtitle="Debes cambiar tu contraseña temporal antes de continuar."
        />
      )}
      {!done && (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {error && <Notice tone="error">{error}</Notice>}

          <InputGroup label="Contraseña actual" required size="lg">
            <Input
              type={showOld ? 'text' : 'password'}
              placeholder="Tu contraseña actual"
              value={oldPassword}
              onChange={(e) => setOldPassword(e.target.value)}
              autoComplete="current-password"
              iconLeft={<Lock size={16} />}
              iconRight={<PasswordToggle shown={showOld} onToggle={() => setShowOld((v) => !v)} />}
            />
          </InputGroup>

          <InputGroup
            label="Nueva contraseña"
            required
            size="lg"
            rules={
              newPassword.length > 0
                ? passwordChecks(newPassword).map(({ rule, ok }) => ({ ok, label: rule.label }))
                : []
            }
          >
            <Input
              type={showNew ? 'text' : 'password'}
              placeholder={PASSWORD_PLACEHOLDER}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              iconLeft={<Lock size={16} />}
              iconRight={<PasswordToggle shown={showNew} onToggle={() => setShowNew((v) => !v)} />}
            />
          </InputGroup>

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
          >
            Cambiar contraseña
          </Button>
        </form>
      )}
      {connectionModal}
    </AuthLayout>
  )
}
