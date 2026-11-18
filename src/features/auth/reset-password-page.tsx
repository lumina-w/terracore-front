import { ArrowLeft, CheckCircle2, KeyRound, Lock } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { InputGroup } from '@/components/molecules/input-group'
import { Notice } from '@/components/molecules/notice'
import { SaveButton } from '@/components/ui/action-buttons'
import { Input } from '@/components/ui/input'
import { TextAction } from '@/components/ui/text-action'
import { ScreenHeader } from '@/components/molecules/screen-header'
import { PasswordToggle } from '@/components/ui/password-toggle'
import { AuthLayout } from '@/features/auth/auth-layout'
import { AuthError, resetPassword } from '@/services/auth'
import { isStrongPassword, passwordChecks, PASSWORD_PLACEHOLDER } from '@/lib/password'

export function ResetPasswordPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''

  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  const isValid = isStrongPassword(password) && password === confirm

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!token) {
      setError('Token inválido o expirado.')
      return
    }
    setError(null)
    setLoading(true)
    try {
      await resetPassword(token, password)
      setDone(true)
      setTimeout(() => {
        sessionStorage.setItem('resetSuccess', '1')
        navigate('/ingresar')
      }, 2000)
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
          title="Nueva contraseña"
          subtitle="Ingresa tu nueva contraseña para TerraCore."
        />
      )}
      {!done && (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {error && <Notice tone="error">{error}</Notice>}

          <InputGroup
            label="Nueva contraseña"
            required
            size="lg"
            rules={
              password.length > 0
                ? passwordChecks(password).map(({ rule, ok }) => ({ ok, label: rule.label }))
                : []
            }
          >
            <Input
              type={showPass ? 'text' : 'password'}
              placeholder={PASSWORD_PLACEHOLDER}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              iconLeft={<Lock size={16} />}
              iconRight={
                <PasswordToggle shown={showPass} onToggle={() => setShowPass((v) => !v)} />
              }
            />
          </InputGroup>

          <InputGroup
            label="Confirmar contraseña"
            required
            size="lg"
            error={
              confirm.length > 0 && password !== confirm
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

          <SaveButton
            type="submit"
            size="lg"
            fullWidth
            loading={loading}
            disabled={!isValid || loading}
          />
        </form>
      )}
      <div className="mt-5 flex justify-center">
        <TextAction onClick={() => navigate('/ingresar')} icon={<ArrowLeft size={14} />}>
          Volver al inicio de sesión
        </TextAction>
      </div>
    </AuthLayout>
  )
}
