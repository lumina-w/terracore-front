import { Eye, EyeOff, CheckCircle2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { acceptInvitation } from '@/services/auth'

function PwRule({ ok, label }: { ok: boolean; label: string }) {
  return (
    <div className="flex items-center gap-1.5 text-[12px]">
      <span className={ok ? 'text-green-600' : 'text-muted-foreground'}>{ok ? '✓' : '×'}</span>
      <span className={ok ? 'text-green-600' : 'text-muted-foreground'}>{label}</span>
    </div>
  )
}

export function AcceptInvitationPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''

  const [fullName,     setFullName]     = useState('')
  const [password,     setPassword]     = useState('')
  const [confirm,      setConfirm]      = useState('')
  const [showPass,     setShowPass]     = useState(false)
  const [showConfirm,  setShowConfirm]  = useState(false)
  const [loading,      setLoading]      = useState(false)
  const [error,        setError]        = useState<string | null>(null)
  const [done,         setDone]         = useState(false)

  if (!token) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-4">
        <div className="w-full max-w-[420px] bg-card border border-border rounded-2xl p-8 shadow-lg text-center space-y-4">
          <img src="/logo.png" alt="TerraCore" className="h-10 mx-auto" />
          <p className="text-sm font-semibold text-destructive-700">Token inválido o faltante.</p>
          <p className="text-xs text-muted-foreground">El enlace de invitación no es válido. Solicitá uno nuevo.</p>
          <Link to="/login" className="text-xs text-primary hover:underline">Ir al inicio de sesión</Link>
        </div>
      </div>
    )
  }

  const pwOk = {
    length:  password.length >= 8,
    match:   password === confirm && confirm.length > 0,
  }

  const isValid = fullName.trim().length > 0 && pwOk.length && pwOk.match

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      await acceptInvitation(token, fullName.trim(), password)
      setDone(true)
      setTimeout(() => {
        sessionStorage.setItem('invitationSuccess', '1')
        navigate('/login')
      }, 2000)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error inesperado.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <div className="w-full max-w-[420px] bg-card border border-border rounded-2xl p-8 shadow-lg">
        <div className="mb-6 text-center">
          <img src="/logo.png" alt="TerraCore" className="h-10 mx-auto mb-4" />
          <h1 className="text-xl font-bold text-foreground mb-1">Activar cuenta</h1>
          <p className="text-sm text-muted-foreground">
            Completá tu perfil para acceder a TerraCore.
          </p>
        </div>

        {done ? (
          <div className="flex flex-col items-center gap-3 py-4 text-center">
            <CheckCircle2 size={40} className="text-success" />
            <p className="text-sm font-medium text-foreground">
              ¡Cuenta creada! Redirigiendo al inicio de sesión…
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {error && (
              <div className="text-sm text-destructive-700 bg-destructive-100 border border-destructive-200 rounded-lg px-3 py-2.5">
                {error}
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <label className="text-[12.5px] font-medium text-foreground">
                Nombre completo <span className="text-orange-500">*</span>
              </label>
              <Input
                type="text"
                placeholder="Ej. Juan Pérez"
                value={fullName}
                onChange={e => setFullName(e.target.value)}
                autoComplete="name"
                autoFocus
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[12.5px] font-medium text-foreground">
                Contraseña <span className="text-orange-500">*</span>
              </label>
              <Input
                type={showPass ? 'text' : 'password'}
                placeholder="Mínimo 8 caracteres"
                value={password}
                onChange={e => setPassword(e.target.value)}
                autoComplete="new-password"
                iconRight={
                  <button type="button" onClick={() => setShowPass(v => !v)}
                    className="text-muted-foreground hover:text-foreground transition-colors">
                    {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                }
              />
              {password.length > 0 && (
                <div className="mt-1 flex flex-col gap-1">
                  <PwRule ok={pwOk.length} label="Mínimo 8 caracteres" />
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
                onChange={e => setConfirm(e.target.value)}
                autoComplete="new-password"
                iconRight={
                  <button type="button" onClick={() => setShowConfirm(v => !v)}
                    className="text-muted-foreground hover:text-foreground transition-colors">
                    {showConfirm ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                }
              />
              {confirm.length > 0 && !pwOk.match && (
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
              Activar cuenta
            </Button>

            <p className="text-center text-xs text-muted-foreground pt-1">
              ¿Ya tenés cuenta?{' '}
              <Link to="/login" className="text-primary hover:underline font-medium">
                Iniciá sesión
              </Link>
            </p>
          </form>
        )}
      </div>
    </div>
  )
}
