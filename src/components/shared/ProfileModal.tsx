import React, { useState, useEffect } from 'react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { getMe, updateMe, changePassword } from '@/features/usuarios/usuariosService'
import type { Usuario } from '@/features/usuarios/types'

// ── Helpers ────────────────────────────────────────────────────────────────
function initialsFrom(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '??'
  const a = parts[0][0] ?? ''
  const b = parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : ''
  return (a + b).toUpperCase()
}

const fldCls = 'w-full h-[38px] px-3 border border-border rounded-md text-sm text-foreground bg-card transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring'
const lblCls = 'text-xs font-semibold text-muted-foreground'

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex flex-col gap-1.5"><label className={lblCls}>{label}</label>{children}</div>
}

function RoleBadge({ role }: { role: string }) {
  const cls =
    role === 'Administrador' ? 'bg-primary-100 text-primary-800 border-primary-200' :
    role === 'Operario'      ? 'bg-accent-100 text-accent-700 border-accent-200' :
    'bg-muted text-muted-foreground border-border'
  return (
    <span className={cn('inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap', cls)}>
      {role}
    </span>
  )
}

// ── ProfileModal ───────────────────────────────────────────────────────────
interface ProfileDraft {
  nombre: string
  correo: string
  telefono: string
  documento: string
  direccion: string
  rol: string
}

export function ProfileModal({ onClose, onSave }: {
  onClose: () => void
  onSave: (msg: string, kind?: 'ok' | 'error') => void
}) {
  const [tab, setTab]   = useState<'info' | 'password'>('info')
  const [profile, setP] = useState<ProfileDraft>({
    nombre: '', correo: '', telefono: '', documento: '', direccion: '', rol: '',
  })
  const setF = (k: keyof ProfileDraft, v: string) => setP(p => ({ ...p, [k]: v }))

  const [pw, setPw]       = useState({ current: '', next: '', confirm: '' })
  const [pwError, setPwE] = useState<string | null>(null)
  const setPwF = (k: keyof typeof pw, v: string) => setPw(p => ({ ...p, [k]: v }))

  useEffect(() => {
    getMe().then((u: Usuario) => {
      setP(p => ({ ...p, nombre: u.nombre, correo: u.correo, telefono: u.telefono, rol: u.rol }))
    }).catch(() => {})
  }, [])

  const emailOk   = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.correo)
  const infoValid = profile.nombre.trim().length >= 2 && emailOk

  const pwLong   = pw.next.length >= 8
  const pwNum    = /\d/.test(pw.next)
  const pwUpper  = /[A-Z]/.test(pw.next)
  const pwSymbol = /[^A-Za-z0-9]/.test(pw.next)
  const pwMatch  = pw.next === pw.confirm && pw.confirm.length > 0
  const pwValid  = pw.current.length > 0 && pwLong && pwNum && pwUpper && pwSymbol && pwMatch

  const tabCls = (active: boolean) => cn(
    'px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors duration-[120ms] cursor-pointer',
    active
      ? 'border-primary text-primary'
      : 'border-transparent text-muted-foreground hover:text-foreground',
  )

  const reqItem = (ok: boolean, label: string) => (
    <div className="flex items-center gap-1.5 text-xs">
      <Icon name={ok ? 'check' : 'x'} size={13}
        className={ok ? 'text-success-500' : 'text-muted-foreground/50'} />
      <span className={ok ? 'text-success-foreground' : 'text-muted-foreground'}>{label}</span>
    </div>
  )

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center md:p-6 bg-primary-900/40"
      onClick={onClose}
    >
      <div
        className="bg-card shadow-xl w-full h-full md:rounded-xl md:max-w-[560px] md:h-auto md:max-h-[calc(100vh-48px)] flex flex-col overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-5 border-b border-border shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">Editar perfil</h2>
              <p className="text-sm text-muted-foreground">Actualiza tu información personal y credenciales.</p>
            </div>
            <button type="button" onClick={onClose}
              className="w-8 h-8 rounded-md inline-flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-[120ms] cursor-pointer shrink-0 mt-0.5">
              <Icon name="x" size={16} />
            </button>
          </div>
          <div className="flex gap-0 mt-4 -mb-5 border-b border-border">
            <button type="button" className={tabCls(tab === 'info')}     onClick={() => setTab('info')}>
              Información personal
            </button>
            <button type="button" className={tabCls(tab === 'password')} onClick={() => setTab('password')}>
              Contraseña
            </button>
          </div>
        </div>

        {/* Tab: Información personal */}
        {tab === 'info' && (
          <>
            <div className="px-6 py-5 overflow-y-auto flex-1">
              <div className="flex flex-col items-center gap-3 mb-6">
                <div className="w-20 h-20 rounded-full bg-primary-600 flex items-center justify-center text-2xl font-bold text-white select-none">
                  {initialsFrom(profile.nombre)}
                </div>
                <div className="text-center">
                  <p className="font-semibold text-foreground text-sm">{profile.nombre || '—'}</p>
                  {profile.rol && <RoleBadge role={profile.rol} />}
                </div>
                <div className="flex items-center gap-2">
                  <button type="button"
                    className="inline-flex items-center gap-1.5 px-3 h-8 rounded-md text-xs font-semibold border border-border bg-card hover:bg-muted transition-colors duration-[120ms] cursor-pointer text-foreground">
                    <Icon name="camera" size={14} /> Cambiar foto
                  </button>
                  <button type="button"
                    className="inline-flex items-center gap-1.5 px-3 h-8 rounded-md text-xs font-semibold border border-border bg-card hover:bg-muted transition-colors duration-[120ms] cursor-pointer text-muted-foreground">
                    Quitar
                  </button>
                </div>
                <p className="text-xs text-muted-foreground text-center max-w-xs">
                  Por ahora se muestran tus iniciales. JPG o PNG, máximo 2 MB.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
                <div className="col-span-2">
                  <Field label="Nombre completo">
                    <input className={fldCls} placeholder="Tu nombre completo"
                      value={profile.nombre} onChange={e => setF('nombre', e.target.value)} />
                  </Field>
                </div>
                <Field label="Correo electrónico">
                  <div className="flex flex-col gap-1">
                    <input
                      className={cn(fldCls, !emailOk && profile.correo.length > 0 && 'border-destructive')}
                      type="email" placeholder="correo@terracore.co"
                      value={profile.correo} onChange={e => setF('correo', e.target.value)}
                    />
                    {!emailOk && profile.correo.length > 0 && (
                      <span className="text-xs text-destructive-700">Correo inválido.</span>
                    )}
                  </div>
                </Field>
                <Field label="Teléfono">
                  <input className={fldCls} placeholder="+57 300 000 0000"
                    value={profile.telefono} onChange={e => setF('telefono', e.target.value)} />
                </Field>
                <Field label="Documento de identidad">
                  <input className={fldCls} placeholder="Ej. 1.032.000.000"
                    value={profile.documento} onChange={e => setF('documento', e.target.value)} />
                </Field>
                <Field label="Rol">
                  <input className={cn(fldCls, 'bg-muted text-muted-foreground cursor-not-allowed')}
                    value={profile.rol || '—'} disabled readOnly />
                </Field>
                <div className="col-span-2">
                  <Field label="Dirección">
                    <input className={fldCls} placeholder="Calle, ciudad"
                      value={profile.direccion} onChange={e => setF('direccion', e.target.value)} />
                  </Field>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
              <Button variant="secondary" onClick={onClose}>Cancelar</Button>
              <Button variant="primary" disabled={!infoValid}
                onClick={async () => {
                  if (!infoValid) return
                  try {
                    await updateMe({ nombre: profile.nombre, correo: profile.correo, telefono: profile.telefono })
                    onSave('Perfil actualizado correctamente')
                    onClose()
                  } catch (e) {
                    onSave(e instanceof Error ? e.message : String(e), 'error')
                  }
                }}>
                Guardar cambios
              </Button>
            </div>
          </>
        )}

        {/* Tab: Contraseña */}
        {tab === 'password' && (
          <>
            <div className="px-6 py-5 overflow-y-auto flex-1 space-y-3.5">
              <Field label="Contraseña actual">
                <input className={fldCls} type="password" placeholder="••••••••"
                  value={pw.current} onChange={e => setPwF('current', e.target.value)} />
              </Field>
              <Field label="Nueva contraseña">
                <input className={fldCls} type="password" placeholder="••••••••"
                  value={pw.next} onChange={e => setPwF('next', e.target.value)} />
              </Field>
              <Field label="Confirmar nueva contraseña">
                <div className="flex flex-col gap-1">
                  <input
                    className={cn(fldCls, pw.confirm.length > 0 && !pwMatch && 'border-destructive')}
                    type="password" placeholder="••••••••"
                    value={pw.confirm} onChange={e => setPwF('confirm', e.target.value)}
                  />
                  {pw.confirm.length > 0 && !pwMatch && (
                    <span className="text-xs text-destructive-700">Las contraseñas no coinciden.</span>
                  )}
                </div>
              </Field>
              <div className="bg-muted rounded-lg px-4 py-3 mt-1">
                <p className="text-xs font-semibold text-muted-foreground mb-2.5">Tu contraseña debería tener:</p>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
                  {reqItem(pwLong,   '8 caracteres o más')}
                  {reqItem(pwNum,    'Un número')}
                  {reqItem(pwUpper,  'Una mayúscula')}
                  {reqItem(pwSymbol, 'Un símbolo')}
                </div>
              </div>
              {pwError && (
                <p className="text-xs text-destructive-700">{pwError}</p>
              )}
            </div>
            <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
              <Button variant="secondary" onClick={onClose}>Cancelar</Button>
              <Button variant="primary" disabled={!pwValid}
                onClick={async () => {
                  if (!pwValid) return
                  setPwE(null)
                  try {
                    await changePassword(pw.current, pw.next)
                    onSave('Contraseña actualizada')
                    onClose()
                  } catch (e) {
                    setPwE(e instanceof Error ? e.message : String(e))
                  }
                }}>
                Actualizar contraseña
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
