import { Eye, EyeOff, CheckCircle2, Check, X } from 'lucide-react'
import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AuthError, changePassword } from '@/services/auth'
import { useAuth } from '@/context/auth-context'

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

export function ChangePasswordPage() {
  const navigate = useNavigate()
  const { clearMustChangePassword } = useAuth()

  const [oldPassword, setOldPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showOld, setShowOld] = useState(false)
  const [showNew, setShowNew] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  const isValid =
    oldPassword.length > 0 &&
    newPassword.length >= 10 &&
    /[A-Z]/.test(newPassword) &&
    /[a-z]/.test(newPassword) &&
    /[^A-Za-z0-9]/.test(newPassword) &&
    newPassword === confirm

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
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
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <div className="w-full max-w-[420px] bg-card border border-border rounded-2xl p-8 shadow-lg">
        <div className="mb-6 text-center">
          <img src="/logo.png" alt="TerraCore" className="h-10 mx-auto mb-4" />
          <h1 className="text-xl font-bold text-foreground mb-1">Cambiar contraseña</h1>
          <p className="text-sm text-muted-foreground">
            Debes cambiar tu contraseña temporal antes de continuar.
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
                Contraseña actual <span className="text-orange-500">*</span>
              </label>
              <Input
                type={showOld ? 'text' : 'password'}
                placeholder="Tu contraseña actual"
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                autoComplete="current-password"
                iconRight={
                  <button
                    type="button"
                    onClick={() => setShowOld((v) => !v)}
                    className="text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {showOld ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                }
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[12.5px] font-medium text-foreground">
                Nueva contraseña <span className="text-orange-500">*</span>
              </label>
              <Input
                type={showNew ? 'text' : 'password'}
                placeholder="Mínimo 10 caracteres"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                iconRight={
                  <button
                    type="button"
                    onClick={() => setShowNew((v) => !v)}
                    className="text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {showNew ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                }
              />
              {newPassword.length > 0 && (
                <div className="mt-1 flex flex-col gap-1">
                  <PwRule ok={newPassword.length >= 10} label="10 caracteres" />
                  <PwRule ok={/[A-Z]/.test(newPassword)} label="Una mayúscula" />
                  <PwRule ok={/[a-z]/.test(newPassword)} label="Una minúscula" />
                  <PwRule ok={/[^A-Za-z0-9]/.test(newPassword)} label="Un símbolo" />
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
              {confirm.length > 0 && newPassword !== confirm && (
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
              Cambiar contraseña
            </Button>
          </form>
        )}
      </div>
    </div>
  )
}
