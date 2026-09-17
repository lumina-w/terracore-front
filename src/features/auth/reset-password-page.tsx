import { Eye, EyeOff, CheckCircle2, Check, X } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AuthError, resetPassword } from '@/services/auth'

function PwRule({ ok, label }: { ok: boolean; label: string }) {
  return (
    <div className="flex items-center gap-1.5 text-[12px]">
      {ok ? (
        <Check size={12} className="text-green-600 shrink-0" />
      ) : (
        <X size={12} className="text-muted-foreground shrink-0" />
      )}
      <span className={ok ? 'text-green-600' : 'text-muted-foreground'}>{label}</span>
    </div>
  )
}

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

  const isValid =
    password.length >= 10 &&
    /[A-Z]/.test(password) &&
    /[a-z]/.test(password) &&
    /[^A-Za-z0-9]/.test(password) &&
    password === confirm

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
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <div className="w-full max-w-[420px] bg-card border border-border rounded-2xl p-8 shadow-lg">
        <div className="mb-6 text-center">
          <img src="/logo.png" alt="TerraCore" className="h-10 mx-auto mb-4" />
          <h1 className="text-xl font-bold text-foreground mb-1">Nueva contraseña</h1>
          <p className="text-sm text-muted-foreground">
            Ingresá tu nueva contraseña para TerraCore.
          </p>
        </div>

        {done ? (
          <div className="flex flex-col items-center gap-3 py-4 text-center">
            <CheckCircle2 size={40} className="text-success" />
            <p className="text-sm font-medium text-foreground">
              ¡Contraseña actualizada! Redirigiendo…
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {error && (
              <div
                className="text-sm text-destructive-700 bg-destructive-100
                              border border-destructive-200 rounded-lg px-3 py-2.5"
              >
                {error}
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <label className="text-[12.5px] font-medium text-foreground">
                Nueva contraseña <span className="text-orange-500">*</span>
              </label>
              <Input
                type={showPass ? 'text' : 'password'}
                placeholder="Mínimo 10 caracteres"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                iconRight={
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                }
              />
              {password.length > 0 && (
                <div className="mt-1 flex flex-col gap-1">
                  <PwRule ok={password.length >= 10} label="10 caracteres" />
                  <PwRule ok={/[A-Z]/.test(password)} label="Una mayúscula" />
                  <PwRule ok={/[a-z]/.test(password)} label="Una minúscula" />
                  <PwRule ok={/[^A-Za-z0-9]/.test(password)} label="Un símbolo" />
                </div>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[12.5px] font-medium text-foreground">
                Confirmar contraseña <span className="text-orange-500">*</span>
              </label>
              <Input
                type={showConfirm ? 'text' : 'password'}
                placeholder="Repetí la contraseña"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                autoComplete="new-password"
                iconRight={
                  <button
                    type="button"
                    onClick={() => setShowConfirm((v) => !v)}
                    className="text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {showConfirm ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                }
              />
              {confirm.length > 0 && password !== confirm && (
                <p className="text-[11.5px] text-destructive-700 mt-0.5">
                  Las contraseñas no coinciden.
                </p>
              )}
            </div>

            <Button
              type="submit"
              variant="primary"
              fullWidth
              loading={loading}
              disabled={!isValid || loading}
              className="mt-2 cursor-pointer"
            >
              Guardar nueva contraseña
            </Button>
          </form>
        )}
      </div>
    </div>
  )
}
