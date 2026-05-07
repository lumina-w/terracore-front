import React, { useState, useMemo, useRef, useEffect } from 'react'
import { AppLayout } from '@/components/layout/AppLayout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Icon } from '@/components/ui/icon'
import { cn } from '@/lib/utils'

// ── Types ──────────────────────────────────────────────────────────────────
type Rol = 'Administrador' | 'Operario' | 'Solo lectura'

interface Usuario {
  id: string
  nombre: string
  rol: Rol
  correo: string
  telefono: string
  activo: boolean
  ultimoAcceso: string
  ingreso: string
}

type ModalState =
  | { kind: 'new' }
  | { kind: 'edit'; row: Usuario }
  | { kind: 'rol'; row: Usuario }
  | { kind: 'delete'; row: Usuario }

// ── Constants ──────────────────────────────────────────────────────────────
const ROLES: Rol[] = ['Administrador', 'Operario', 'Solo lectura']

const ROLE_DESCRIPTIONS: Record<Rol, string> = {
  'Administrador': 'Acceso total a inventarios, operaciones y administración.',
  'Operario':      'Registra animales, producción, salud e insumos en campo.',
  'Solo lectura':  'Puede consultar todos los módulos pero no editar.',
}

const INVITE_ROLE_DESCRIPTIONS: Record<Rol, string> = {
  'Administrador': 'Acceso total a la plataforma y gestión de usuarios.',
  'Operario':      'Registra animales, producción, salud e insumos en campo.',
  'Solo lectura':  'Solo puede consultar información, sin modificar datos.',
}

// ── Seed ───────────────────────────────────────────────────────────────────
const SEED: Usuario[] = [
  { id: 'USR-001', nombre: 'Valentina Ramírez', rol: 'Administrador', correo: 'valentina.ramirez@terracore.co', telefono: '+57 318 442 1209', activo: true,  ultimoAcceso: '2026-05-06T07:42', ingreso: '2024-02-12' },
  { id: 'USR-002', nombre: 'Carlos Mejía',      rol: 'Operario',      correo: 'carlos.mejia@terracore.co',     telefono: '+57 312 884 0918', activo: true,  ultimoAcceso: '2026-05-05T16:15', ingreso: '2024-08-03' },
  { id: 'USR-003', nombre: 'Andrea Quintero',   rol: 'Operario',      correo: 'andrea.quintero@terracore.co',  telefono: '+57 301 220 9012', activo: true,  ultimoAcceso: '2026-05-06T05:58', ingreso: '2025-01-18' },
  { id: 'USR-004', nombre: 'José Patiño',       rol: 'Operario',      correo: 'jose.patino@terracore.co',      telefono: '+57 320 117 4422', activo: true,  ultimoAcceso: '2026-05-04T14:02', ingreso: '2024-11-09' },
  { id: 'USR-005', nombre: 'Lucía Bernal',      rol: 'Solo lectura',  correo: 'lucia.bernal@contadores.co',    telefono: '+57 313 776 1188', activo: true,  ultimoAcceso: '2026-04-30T09:11', ingreso: '2025-03-22' },
  { id: 'USR-006', nombre: 'Miguel Cárdenas',   rol: 'Operario',      correo: 'miguel.cardenas@terracore.co',  telefono: '+57 318 005 6724', activo: false, ultimoAcceso: '2026-02-14T11:34', ingreso: '2023-09-05' },
  { id: 'USR-007', nombre: 'Diana Salgado',     rol: 'Solo lectura',  correo: 'diana.salgado@contadores.co',   telefono: '+57 304 552 9821', activo: false, ultimoAcceso: '2026-01-22T17:48', ingreso: '2024-05-30' },
  { id: 'USR-008', nombre: 'Esteban Rojas',     rol: 'Operario',      correo: 'esteban.rojas@terracore.co',    telefono: '+57 311 449 6612', activo: true,  ultimoAcceso: '2026-05-06T06:20', ingreso: '2025-07-14' },
  { id: 'USR-009', nombre: 'Paula Restrepo',    rol: 'Administrador', correo: 'paula.restrepo@terracore.co',   telefono: '+57 316 882 1037', activo: true,  ultimoAcceso: '2026-05-05T20:05', ingreso: '2024-04-10' },
]

// ── Helpers ────────────────────────────────────────────────────────────────
function initialsFrom(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '??'
  const a = parts[0][0] ?? ''
  const b = parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : ''
  return (a + b).toUpperCase()
}

function fmtDate(iso: string) {
  if (!iso) return '—'
  const [y, m, d] = iso.split('-')
  return y && m && d ? `${d}/${m}/${y}` : '—'
}

function fmtDateTime(iso: string): { abs: string; rel: string } | null {
  if (!iso) return null
  const dt = new Date(iso)
  if (isNaN(dt.getTime())) return null
  const now = new Date()
  const diffH = (now.getTime() - dt.getTime()) / 36e5
  const day = String(dt.getDate()).padStart(2, '0')
  const mo  = String(dt.getMonth() + 1).padStart(2, '0')
  const yr  = dt.getFullYear()
  const hh  = String(dt.getHours()).padStart(2, '0')
  const mm  = String(dt.getMinutes()).padStart(2, '0')
  const abs = `${day}/${mo}/${yr} · ${hh}:${mm}`
  let rel = ''
  if (diffH < 1)        rel = 'hace minutos'
  else if (diffH < 24)  rel = `hace ${Math.floor(diffH)} h`
  else if (diffH < 720) rel = `hace ${Math.floor(diffH / 24)} d`
  else                  rel = 'hace meses'
  return { abs, rel }
}

function nextUsrId(existingIds: string[]) {
  const nums = existingIds.map(id => {
    const m = id.match(/USR-(\d+)/)
    return m ? parseInt(m[1], 10) : 0
  })
  const max = nums.length ? Math.max(...nums) : 0
  return `USR-${String(max + 1).padStart(3, '0')}`
}

// ── RolePill ───────────────────────────────────────────────────────────────
function RolePill({ value }: { value: Rol }) {
  const cls: Record<Rol, string> = {
    'Administrador': 'bg-primary-100 text-primary-800 border-primary-200',
    'Operario':      'bg-accent-100 text-accent-700 border-accent-200',
    'Solo lectura':  'bg-muted text-muted-foreground border-border',
  }
  return (
    <span className={cn(
      'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap',
      cls[value],
    )}>
      {value}
    </span>
  )
}

// ── StateDot ───────────────────────────────────────────────────────────────
function StateDot({ active }: { active: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap">
      <span className={cn(
        'w-2 h-2 rounded-full shrink-0',
        active ? 'bg-success-500' : 'bg-muted-foreground/40',
      )} />
      <span className={active ? 'text-success-foreground' : 'text-muted-foreground'}>
        {active ? 'Activo' : 'Inactivo'}
      </span>
    </span>
  )
}

// ── UserAvatar ─────────────────────────────────────────────────────────────
function UserAvatar({ nombre, rol }: { nombre: string; rol: Rol }) {
  const bg: Record<Rol, string> = {
    'Administrador': 'bg-primary-600',
    'Operario':      'bg-accent-500',
    'Solo lectura':  'bg-muted-foreground/30',
  }
  const fg: Record<Rol, string> = {
    'Administrador': 'text-white',
    'Operario':      'text-white',
    'Solo lectura':  'text-foreground',
  }
  return (
    <span className={cn(
      'w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-sm font-semibold select-none',
      bg[rol], fg[rol],
    )}>
      {initialsFrom(nombre)}
    </span>
  )
}

// ── RowMenu ────────────────────────────────────────────────────────────────
type RowAction = 'edit' | 'rol' | 'password' | 'toggle' | 'delete'

function RowMenu({ row, onAction }: {
  row: Usuario
  onAction: (kind: RowAction, row: Usuario) => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const fire = (kind: RowAction) => { setOpen(false); onAction(kind, row) }

  const itemCls = 'flex items-center gap-2 w-full px-3 py-2 text-sm text-foreground hover:bg-muted transition-colors duration-[120ms] cursor-pointer text-left'

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        title="Acciones"
        onClick={() => setOpen(o => !o)}
        className="w-8 h-8 rounded-md inline-flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-[120ms] cursor-pointer"
      >
        <Icon name="ellipsis-vertical" size={16} />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-1 z-50 min-w-[196px] bg-card border border-border rounded-md shadow-lg py-1 overflow-hidden">
          <button className={itemCls} onClick={() => fire('edit')}>
            <Icon name="pencil" size={15} /> Editar usuario
          </button>
          <button className={itemCls} onClick={() => fire('rol')}>
            <Icon name="shield" size={15} /> Cambiar rol
          </button>
          <button className={itemCls} onClick={() => fire('password')}>
            <Icon name="key-round" size={15} /> Restablecer contraseña
          </button>
          <button className={itemCls} onClick={() => fire('toggle')}>
            <Icon name="power" size={15} /> {row.activo ? 'Desactivar' : 'Activar'}
          </button>
          <div className="my-1 border-t border-border" />
          <button className={cn(itemCls, 'text-destructive-700 hover:bg-destructive-100')} onClick={() => fire('delete')}>
            <Icon name="trash-2" size={15} /> Eliminar
          </button>
        </div>
      )}
    </div>
  )
}

// ── Field ──────────────────────────────────────────────────────────────────
const fldCls = 'w-full h-[38px] px-3 border border-border rounded-md text-sm text-foreground bg-card transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring'
const lblCls = 'text-xs font-semibold text-muted-foreground'

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex flex-col gap-1.5"><label className={lblCls}>{label}</label>{children}</div>
}

// ── UsuarioForm (edit only) ────────────────────────────────────────────────
type UsuarioDraft = Omit<Usuario, 'activo'> & { activo: boolean }

function UsuarioForm({ title, sub, initial, onCancel, onSave }: {
  title: string; sub: string; initial?: Usuario
  onCancel: () => void; onSave: (u: Usuario) => void
}) {
  const [d, setD] = useState<UsuarioDraft>(() => initial ?? {
    id: '', nombre: '', rol: 'Operario', correo: '', telefono: '',
    activo: true, ultimoAcceso: '', ingreso: new Date().toISOString().slice(0, 10),
  })
  const set = (k: keyof UsuarioDraft, v: string | boolean) => setD(p => ({ ...p, [k]: v }))
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.correo)
  const valid   = d.id.trim() && d.nombre.trim().length >= 2 && emailOk && d.rol

  const ua = d.ultimoAcceso ? fmtDateTime(d.ultimoAcceso) : null

  return (
    <>
      <div className="px-6 py-5 border-b border-border shrink-0">
        <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">{title}</h2>
        <p className="text-sm text-muted-foreground">{sub}</p>
      </div>
      <div className="px-6 py-5 overflow-y-auto flex-1">
        <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
          <Field label="ID">
            <input className={fldCls} placeholder="USR-010"
              value={d.id} onChange={e => set('id', e.target.value.toUpperCase())} />
          </Field>
          <Field label="Estado">
            <div className="relative">
              <select
                value={d.activo ? '1' : '0'}
                onChange={e => set('activo', e.target.value === '1')}
                className={cn(fldCls, 'appearance-none pr-8 cursor-pointer')}
              >
                <option value="1">Activo</option>
                <option value="0">Inactivo</option>
              </select>
              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
                <Icon name="chevron-down" size={14} />
              </span>
            </div>
          </Field>
          <div className="col-span-2">
            <Field label="Nombre completo">
              <input className={fldCls} placeholder="Ej. Carlos Mejía"
                value={d.nombre} onChange={e => set('nombre', e.target.value)} />
            </Field>
          </div>
          <Field label="Correo electrónico">
            <div className="flex flex-col gap-1">
              <input
                className={cn(fldCls, !emailOk && d.correo.length > 0 && 'border-destructive')}
                type="email" placeholder="usuario@terracore.co"
                value={d.correo} onChange={e => set('correo', e.target.value)}
              />
              {!emailOk && d.correo.length > 0 && (
                <span className="text-xs text-destructive-700">Correo inválido.</span>
              )}
            </div>
          </Field>
          <Field label="Teléfono">
            <input className={fldCls} placeholder="+57 300 000 0000"
              value={d.telefono} onChange={e => set('telefono', e.target.value)} />
          </Field>
          <div className="col-span-2">
            <Field label="Rol">
              <div className="flex flex-col gap-1.5">
                <div className="relative">
                  <select
                    value={d.rol}
                    onChange={e => set('rol', e.target.value as Rol)}
                    className={cn(fldCls, 'appearance-none pr-8 cursor-pointer')}
                  >
                    {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
                  </select>
                  <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
                    <Icon name="chevron-down" size={14} />
                  </span>
                </div>
                <span className="text-xs text-muted-foreground">{ROLE_DESCRIPTIONS[d.rol]}</span>
              </div>
            </Field>
          </div>
          <Field label="Fecha de ingreso">
            <input className={fldCls} type="date"
              value={d.ingreso} onChange={e => set('ingreso', e.target.value)} />
          </Field>
          <Field label="Último acceso">
            <input className={cn(fldCls, 'bg-muted text-muted-foreground cursor-not-allowed')}
              disabled value={ua ? ua.abs : '—'} readOnly />
          </Field>
        </div>
      </div>
      <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
        <Button variant="secondary" onClick={onCancel}>Cancelar</Button>
        <Button variant="primary" disabled={!valid}
          onClick={() => valid && onSave({ ...d, rol: d.rol as Rol })}>
          Guardar
        </Button>
      </div>
    </>
  )
}

// ── InviteForm ─────────────────────────────────────────────────────────────
function InviteForm({ existingIds, onCancel, onSave }: {
  existingIds: string[]
  onCancel: () => void
  onSave: (u: Usuario) => void
}) {
  const autoId = useMemo(() => nextUsrId(existingIds), [existingIds])
  const [d, setD] = useState({
    nombre: '',
    rol: 'Operario' as Rol,
    correo: '',
    telefono: '',
    activo: true,
    ingreso: new Date().toISOString().slice(0, 10),
  })
  const set = <K extends keyof typeof d>(k: K, v: typeof d[K]) => setD(p => ({ ...p, [k]: v }))
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.correo)
  const valid   = d.nombre.trim().length >= 2 && emailOk

  return (
    <>
      <div className="px-6 py-5 border-b border-border shrink-0">
        <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">Invitar nuevo usuario</h2>
        <p className="text-sm text-muted-foreground">Se enviará un correo con instrucciones de acceso.</p>
      </div>
      <div className="px-6 py-5 overflow-y-auto flex-1">
        <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
          <Field label="ID">
            <input className={cn(fldCls, 'bg-muted text-muted-foreground cursor-not-allowed font-mono')}
              value={autoId} disabled readOnly />
          </Field>
          <Field label="Estado">
            <div className="relative">
              <select
                value={d.activo ? '1' : '0'}
                onChange={e => set('activo', e.target.value === '1')}
                className={cn(fldCls, 'appearance-none pr-8 cursor-pointer')}
              >
                <option value="1">Activo</option>
                <option value="0">Inactivo</option>
              </select>
              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
                <Icon name="chevron-down" size={14} />
              </span>
            </div>
          </Field>
          <div className="col-span-2">
            <Field label="Nombre completo">
              <input className={fldCls} placeholder="Ej. Carlos Mejía"
                value={d.nombre} onChange={e => set('nombre', e.target.value)} />
            </Field>
          </div>
          <Field label="Correo electrónico">
            <div className="flex flex-col gap-1">
              <input
                className={cn(fldCls, !emailOk && d.correo.length > 0 && 'border-destructive')}
                type="email" placeholder="usuario@terracore.co"
                value={d.correo} onChange={e => set('correo', e.target.value)}
              />
              {!emailOk && d.correo.length > 0 && (
                <span className="text-xs text-destructive-700">Correo inválido.</span>
              )}
            </div>
          </Field>
          <Field label="Teléfono">
            <input className={fldCls} placeholder="+57 300 000 0000"
              value={d.telefono} onChange={e => set('telefono', e.target.value)} />
          </Field>
          <div className="col-span-2">
            <Field label="Rol">
              <div className="flex flex-col gap-1.5">
                <div className="relative">
                  <select
                    value={d.rol}
                    onChange={e => set('rol', e.target.value as Rol)}
                    className={cn(fldCls, 'appearance-none pr-8 cursor-pointer')}
                  >
                    {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
                  </select>
                  <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
                    <Icon name="chevron-down" size={14} />
                  </span>
                </div>
                <span className="text-xs text-muted-foreground">{INVITE_ROLE_DESCRIPTIONS[d.rol]}</span>
              </div>
            </Field>
          </div>
          <Field label="Fecha de ingreso">
            <input className={fldCls} type="date"
              value={d.ingreso} onChange={e => set('ingreso', e.target.value)} />
          </Field>
          <Field label="Último acceso">
            <input className={cn(fldCls, 'bg-muted text-muted-foreground cursor-not-allowed')}
              disabled value="—" readOnly />
          </Field>
        </div>
      </div>
      <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
        <Button variant="secondary" onClick={onCancel}>Cancelar</Button>
        <Button variant="primary" disabled={!valid}
          onClick={() => valid && onSave({
            id: autoId,
            nombre: d.nombre,
            rol: d.rol,
            correo: d.correo,
            telefono: d.telefono,
            activo: d.activo,
            ultimoAcceso: '',
            ingreso: d.ingreso,
          })}>
          Guardar
        </Button>
      </div>
    </>
  )
}

// ── ChangeRoleForm ─────────────────────────────────────────────────────────
function ChangeRoleForm({ row, onCancel, onSave }: {
  row: Usuario; onCancel: () => void; onSave: (u: Usuario) => void
}) {
  const [rol, setRol] = useState<Rol>(row.rol)
  const changed = rol !== row.rol

  return (
    <>
      <div className="px-6 py-5 border-b border-border shrink-0">
        <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">Cambiar rol — {row.nombre}</h2>
        <p className="text-sm text-muted-foreground">Rol actual: <strong>{row.rol}</strong></p>
      </div>
      <div className="px-6 py-5 overflow-y-auto flex-1 space-y-2.5">
        {ROLES.map(r => (
          <label
            key={r}
            className={cn(
              'flex items-start gap-3 p-3 rounded-lg border cursor-pointer',
              'transition-[border-color,background-color] duration-[120ms]',
              rol === r
                ? 'border-primary bg-primary-50'
                : 'border-border bg-card hover:border-primary/50 hover:bg-muted',
            )}
          >
            <input type="radio" name="rol" checked={rol === r} onChange={() => setRol(r)}
              className="mt-0.5 accent-primary" />
            <div className="flex-1 min-w-0">
              <div className="mb-1"><RolePill value={r} /></div>
              <p className="text-xs text-muted-foreground">{ROLE_DESCRIPTIONS[r]}</p>
            </div>
          </label>
        ))}
      </div>
      <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
        <Button variant="secondary" onClick={onCancel}>Cancelar</Button>
        <Button variant="primary" disabled={!changed}
          onClick={() => changed && onSave({ ...row, rol })}>
          Asignar nuevo rol
        </Button>
      </div>
    </>
  )
}

// ── ProfileModal ───────────────────────────────────────────────────────────
interface ProfileDraft {
  nombre: string
  correo: string
  telefono: string
  documento: string
  direccion: string
}

function ProfileModal({ onClose, onSave }: {
  onClose: () => void
  onSave: (msg: string) => void
}) {
  const [tab, setTab]   = useState<'info' | 'password'>('info')
  const [profile, setP] = useState<ProfileDraft>({
    nombre:    'Valentina Ramírez',
    correo:    'valentina.ramirez@terracore.co',
    telefono:  '+57 318 442 1209',
    documento: '1.032.481.920',
    direccion: 'Cra. 15 #82-54, Bogotá',
  })
  const setF = (k: keyof ProfileDraft, v: string) => setP(p => ({ ...p, [k]: v }))

  const [pw, setPw] = useState({ current: '', next: '', confirm: '' })
  const setPwF = (k: keyof typeof pw, v: string) => setPw(p => ({ ...p, [k]: v }))

  const emailOk      = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.correo)
  const infoValid    = profile.nombre.trim().length >= 2 && emailOk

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
          {/* Tabs */}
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
              {/* Avatar block */}
              <div className="flex flex-col items-center gap-3 mb-6">
                <div className="w-20 h-20 rounded-full bg-primary-600 flex items-center justify-center text-2xl font-bold text-white select-none">
                  {initialsFrom(profile.nombre)}
                </div>
                <div className="text-center">
                  <p className="font-semibold text-foreground text-sm">{profile.nombre || '—'}</p>
                  <RolePill value="Administrador" />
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

              {/* Fields */}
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
                    value="Administrador" disabled readOnly />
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
                onClick={() => { onSave('Perfil actualizado correctamente'); onClose() }}>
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
              {/* Requirements box */}
              <div className="bg-muted rounded-lg px-4 py-3 mt-1">
                <p className="text-xs font-semibold text-muted-foreground mb-2.5">Tu contraseña debería tener:</p>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
                  {reqItem(pwLong,   '8 caracteres o más')}
                  {reqItem(pwNum,    'Un número')}
                  {reqItem(pwUpper,  'Una mayúscula')}
                  {reqItem(pwSymbol, 'Un símbolo')}
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
              <Button variant="secondary" onClick={onClose}>Cancelar</Button>
              <Button variant="primary" disabled={!pwValid}
                onClick={() => { onSave('Contraseña actualizada correctamente'); onClose() }}>
                Actualizar contraseña
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// ── SelectNative ───────────────────────────────────────────────────────────
function SelectNative({ value, onChange, options, className }: {
  value: string; onChange: (v: string) => void
  options: Array<{ label: string; value: string }>
  className?: string
}) {
  return (
    <div className="relative">
      <select value={value} onChange={e => onChange(e.target.value)}
        className={cn(
          'appearance-none w-full pl-3 pr-8 border border-border rounded-lg text-sm text-foreground bg-card cursor-pointer',
          'focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring',
          'transition-[border-color,box-shadow] duration-[120ms]',
          className,
        )}
      >
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
        <Icon name="chevron-down" size={14} />
      </span>
    </div>
  )
}

// ── UsuariosContent ────────────────────────────────────────────────────────
function UsuariosContent() {
  const [data, setData]           = useState<Usuario[]>(SEED)
  const [query, setQuery]         = useState('')
  const [rolFilter, setRolFilter] = useState('all')
  const [estadoFilter, setEstado] = useState('all')
  const [sortKey, setSortKey]     = useState<keyof Usuario>('nombre')
  const [sortDir, setSortDir]     = useState<'asc' | 'desc'>('asc')
  const [modal, setModal]         = useState<ModalState | null>(null)
  const [profileOpen, setProfile] = useState(false)
  const [toast, setToast]         = useState<{ text: string; kind: 'ok' | 'error' } | null>(null)
  const [filtersOpen, setFilters] = useState(false)

  const showToast = (text: string, kind: 'ok' | 'error' = 'ok') => {
    setToast({ text, kind }); setTimeout(() => setToast(null), 2400)
  }

  const filtered = useMemo(() => {
    let rows = [...data]
    const q = query.trim().toLowerCase()
    if (q) rows = rows.filter(r =>
      [r.id, r.nombre, r.rol, r.correo, r.telefono].some(v => v.toLowerCase().includes(q)),
    )
    if (rolFilter !== 'all') rows = rows.filter(r => r.rol === rolFilter)
    if (estadoFilter !== 'all') rows = rows.filter(r => r.activo === (estadoFilter === 'activo'))
    rows.sort((a, b) => {
      let av: string | number
      let bv: string | number
      if (sortKey === 'activo') {
        av = a.activo ? 1 : 0; bv = b.activo ? 1 : 0
      } else {
        av = String(a[sortKey] ?? '').toLowerCase()
        bv = String(b[sortKey] ?? '').toLowerCase()
      }
      if (av < bv) return sortDir === 'asc' ? -1 : 1
      if (av > bv) return sortDir === 'asc' ?  1 : -1
      return 0
    })
    return rows
  }, [data, query, rolFilter, estadoFilter, sortKey, sortDir])

  const onSort = (key: keyof Usuario) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortKey(key); setSortDir('asc') }
  }

  const kpis = useMemo(() => ({
    total: data.length,
    admin: data.filter(r => r.rol === 'Administrador').length,
    oper:  data.filter(r => r.rol === 'Operario').length,
    lect:  data.filter(r => r.rol === 'Solo lectura').length,
  }), [data])

  const hasFilter = !!(query || rolFilter !== 'all' || estadoFilter !== 'all')
  const clearAll  = () => { setQuery(''); setRolFilter('all'); setEstado('all') }

  const handleRowAction = (kind: RowAction, row: Usuario) => {
    if (kind === 'edit')     return setModal({ kind: 'edit', row })
    if (kind === 'rol')      return setModal({ kind: 'rol', row })
    if (kind === 'delete')   return setModal({ kind: 'delete', row })
    if (kind === 'toggle')   {
      const next = !row.activo
      setData(d => d.map(r => r.id === row.id ? { ...r, activo: next } : r))
      showToast(`${row.nombre} ${next ? 'reactivado' : 'desactivado'}`)
    }
    if (kind === 'password') showToast(`Enlace de restablecimiento enviado a ${row.correo}`)
  }

  function ThBtn({ col, label }: { col: keyof Usuario; label: string }) {
    return (
      <button onClick={() => onSort(col)} className={cn(
        'inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors duration-[120ms]',
        sortKey === col ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
      )}>
        {label}
        <span className="inline-flex flex-col text-[9px] leading-[1]">
          <span className={sortKey === col && sortDir === 'asc'  ? 'opacity-100' : 'opacity-40'}>▲</span>
          <span className={sortKey === col && sortDir === 'desc' ? 'opacity-100' : 'opacity-40'}>▼</span>
        </span>
      </button>
    )
  }

  const kpiChips = [
    { label: 'Total',           count: kpis.total, active: rolFilter === 'all' && estadoFilter === 'all', onClick: () => { setRolFilter('all'); setEstado('all') } },
    { label: 'Administradores', count: kpis.admin, active: rolFilter === 'Administrador', onClick: () => setRolFilter(rolFilter === 'Administrador' ? 'all' : 'Administrador') },
    { label: 'Operarios',       count: kpis.oper,  active: rolFilter === 'Operario',      onClick: () => setRolFilter(rolFilter === 'Operario' ? 'all' : 'Operario') },
    { label: 'Solo lectura',    count: kpis.lect,  active: rolFilter === 'Solo lectura',  onClick: () => setRolFilter(rolFilter === 'Solo lectura' ? 'all' : 'Solo lectura') },
  ]

  return (
    <div className="p-4 md:p-6 lg:p-8 space-y-4 md:space-y-6">

      {/* Page header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">Usuarios</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Gestiona el equipo que tiene acceso a TerraCore.</p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-2.5 sm:shrink-0">
          <Button variant="secondary" size="md" className="w-full justify-center sm:w-auto"
            onClick={() => setProfile(true)}>
            Mi perfil
          </Button>
          <Button variant="primary" size="md" iconLeft={<Icon name="plus" size={15} />}
            className="w-full justify-center sm:w-auto"
            onClick={() => setModal({ kind: 'new' })}>
            Invitar usuario
          </Button>
        </div>
      </div>

      {/* KPI strip */}
      <div className="flex flex-wrap gap-2">
        {kpiChips.map(chip => (
          <button key={chip.label} onClick={chip.onClick}
            className={cn(
              'inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-semibold',
              'transition-[border-color,background-color,color] duration-[120ms] cursor-pointer',
              chip.active
                ? 'bg-primary-100 border-primary text-primary-800'
                : 'bg-card border-border text-muted-foreground hover:border-primary/50 hover:text-foreground',
            )}
          >
            <span className={cn('text-sm font-bold tabular-nums', chip.active ? 'text-primary' : 'text-foreground')}>
              {chip.count}
            </span>
            {chip.label}
          </button>
        ))}
      </div>

      {/* Filter bar */}
      <div className="space-y-2 md:space-y-0">
        <div className="flex items-center justify-between md:hidden">
          <span className="text-sm text-muted-foreground">{filtered.length} usuarios</span>
          <button onClick={() => setFilters(f => !f)}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 h-8 rounded-md text-xs font-semibold border transition-colors duration-[120ms] cursor-pointer',
              filtersOpen || hasFilter
                ? 'bg-accent-50 border-accent-200 text-accent-700'
                : 'bg-card border-border text-muted-foreground hover:bg-muted',
            )}>
            <Icon name="filter" size={13} />
            Filtros
            {hasFilter && <span className="w-1.5 h-1.5 rounded-full bg-accent" />}
          </button>
        </div>
        <div className={cn(
          'gap-3.5 md:grid md:grid-cols-[1fr_200px_200px]',
          filtersOpen ? 'grid grid-cols-1' : 'hidden md:grid',
        )}>
          <Input
            iconLeft={<Icon name="search" size={16} />}
            placeholder="Buscar por nombre, correo, rol…"
            value={query}
            onChange={e => setQuery((e.target as HTMLInputElement).value)}
          />
          <SelectNative value={rolFilter} onChange={setRolFilter} className="h-9"
            options={[
              { value: 'all', label: 'Todos los roles' },
              ...ROLES.map(r => ({ value: r, label: r })),
            ]}
          />
          <SelectNative value={estadoFilter} onChange={setEstado} className="h-9"
            options={[
              { value: 'all',      label: 'Todos los estados' },
              { value: 'activo',   label: 'Activos' },
              { value: 'inactivo', label: 'Inactivos' },
            ]}
          />
        </div>
      </div>

      {/* Mobile card list */}
      <div className="md:hidden space-y-3">
        {filtered.length === 0 && (
          <div className="py-12 px-5 text-center text-sm text-muted-foreground">
            <p className="text-base font-semibold mb-1">Sin resultados</p>
            <p>No hay usuarios que coincidan con los filtros actuales.</p>
            {hasFilter && (
              <Button variant="ghost" size="sm" className="mt-3" onClick={clearAll}>
                Limpiar filtros
              </Button>
            )}
          </div>
        )}
        {filtered.map(r => {
          const ua = r.ultimoAcceso ? fmtDateTime(r.ultimoAcceso) : null
          return (
            <div key={r.id} className={cn(
              'bg-card border border-border rounded-lg p-4',
              !r.activo && 'opacity-60',
            )}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <UserAvatar nombre={r.nombre} rol={r.rol} />
                  <div className="min-w-0">
                    <p className="font-semibold text-foreground text-sm truncate">{r.nombre}</p>
                    <p className="text-xs text-muted-foreground font-mono">{r.id}</p>
                  </div>
                </div>
                <RowMenu row={r} onAction={handleRowAction} />
              </div>
              <div className="mt-3 flex flex-wrap gap-2 items-center">
                <RolePill value={r.rol} />
                <StateDot active={r.activo} />
              </div>
              <div className="mt-2 text-xs">
                <span className="font-medium text-foreground">{r.correo}</span>
                {r.telefono && <span className="ml-2 text-muted-foreground">{r.telefono}</span>}
              </div>
              {ua && (
                <div className="mt-1 text-xs text-muted-foreground">
                  Último acceso: {ua.abs}{' '}
                  <span className="opacity-60">({ua.rel})</span>
                </div>
              )}
            </div>
          )
        })}
        <div className="flex items-center justify-between px-1 py-2 text-xs text-muted-foreground">
          <span>
            {filtered.length === data.length
              ? `${data.length} usuarios en total`
              : `Mostrando ${filtered.length} de ${data.length}`}
          </span>
          {hasFilter && (
            <Button variant="ghost" size="sm" iconLeft={<Icon name="x" size={13} />} onClick={clearAll}>
              Limpiar
            </Button>
          )}
        </div>
      </div>

      {/* Desktop table */}
      <div className="hidden md:block bg-card border border-border rounded-lg shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <th className="bg-muted border-b border-border text-left px-4 py-3.5">
                  <ThBtn col="nombre" label="Usuario" />
                </th>
                <th className="bg-muted border-b border-border text-left px-4 py-3.5">
                  <ThBtn col="rol" label="Rol" />
                </th>
                <th className="bg-muted border-b border-border text-left px-4 py-3.5 text-xs font-semibold text-muted-foreground">
                  Correo / Teléfono
                </th>
                <th className="bg-muted border-b border-border text-left px-4 py-3.5">
                  <ThBtn col="activo" label="Estado" />
                </th>
                <th className="bg-muted border-b border-border text-left px-4 py-3.5 hidden lg:table-cell">
                  <ThBtn col="ultimoAcceso" label="Último acceso" />
                </th>
                <th className="bg-muted border-b border-border text-left px-4 py-3.5 hidden lg:table-cell">
                  <ThBtn col="ingreso" label="Ingreso" />
                </th>
                <th className="bg-muted border-b border-border text-right px-4 py-3.5 text-xs font-semibold text-muted-foreground whitespace-nowrap">
                  Acciones
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7}>
                    <div className="py-16 px-5 text-center text-sm text-muted-foreground">
                      <p className="text-base font-semibold mb-1">Sin resultados</p>
                      <p>No hay usuarios que coincidan con los filtros actuales.</p>
                      {hasFilter && (
                        <Button variant="ghost" size="sm" className="mt-3" onClick={clearAll}>
                          Limpiar filtros
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              )}
              {filtered.map(r => {
                const ua = r.ultimoAcceso ? fmtDateTime(r.ultimoAcceso) : null
                return (
                  <tr key={r.id} className={cn(
                    'border-b border-border last:border-0 transition-colors duration-[120ms] hover:bg-muted/50',
                    !r.activo && 'opacity-60',
                  )}>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-3">
                        <UserAvatar nombre={r.nombre} rol={r.rol} />
                        <div>
                          <p className="text-sm font-semibold text-foreground">{r.nombre}</p>
                          <p className="text-xs text-muted-foreground font-mono">{r.id}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <RolePill value={r.rol} />
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="text-sm text-foreground">{r.correo}</p>
                      <p className="text-xs text-muted-foreground tabular-nums">{r.telefono || '—'}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <StateDot active={r.activo} />
                    </td>
                    <td className="px-4 py-3.5 hidden lg:table-cell">
                      {ua ? (
                        <>
                          <p className="text-xs text-foreground tabular-nums">{ua.abs}</p>
                          <p className="text-xs text-muted-foreground">{ua.rel}</p>
                        </>
                      ) : (
                        <span className="text-xs text-muted-foreground">Nunca</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-sm text-muted-foreground tabular-nums hidden lg:table-cell">
                      {fmtDate(r.ingreso)}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <RowMenu row={r} onAction={handleRowAction} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between px-5 py-3.5 border-t border-border bg-muted text-xs text-muted-foreground">
          <span>
            {filtered.length === data.length
              ? `${data.length} usuarios en total`
              : `Mostrando ${filtered.length} de ${data.length}`}
          </span>
          {hasFilter && (
            <Button variant="ghost" size="sm" iconLeft={<Icon name="x" size={13} />} onClick={clearAll}>
              Limpiar todos los filtros
            </Button>
          )}
        </div>
      </div>

      {/* Modals */}
      {modal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center md:p-6 bg-primary-900/40"
          onClick={() => setModal(null)}
        >
          <div
            className="bg-card shadow-xl w-full h-full md:rounded-xl md:max-w-[560px] md:h-auto md:max-h-[calc(100vh-48px)] flex flex-col overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            {modal.kind === 'new' && (
              <InviteForm
                existingIds={data.map(r => r.id)}
                onCancel={() => setModal(null)}
                onSave={u => {
                  if (data.some(r => r.id === u.id)) {
                    showToast(`El ID ${u.id} ya existe`, 'error'); return
                  }
                  setData(d => [u, ...d])
                  setModal(null); showToast(`${u.nombre} agregado al equipo`)
                }}
              />
            )}
            {modal.kind === 'edit' && (
              <UsuarioForm
                title={`Editar ${modal.row.nombre}`}
                sub="Modifica los datos del usuario."
                initial={modal.row}
                onCancel={() => setModal(null)}
                onSave={u => {
                  if (data.some(r => r.id === u.id && r.id !== modal.row.id)) {
                    showToast(`El ID ${u.id} ya existe`, 'error'); return
                  }
                  setData(d => d.map(r => r.id === modal.row.id ? u : r))
                  setModal(null); showToast(`${u.nombre} actualizado`)
                }}
              />
            )}
            {modal.kind === 'rol' && (
              <ChangeRoleForm
                row={modal.row}
                onCancel={() => setModal(null)}
                onSave={u => {
                  setData(d => d.map(r => r.id === u.id ? u : r))
                  setModal(null); showToast(`${u.nombre} ahora es ${u.rol}`)
                }}
              />
            )}
            {modal.kind === 'delete' && (
              <>
                <div className="px-6 py-5 border-b border-border shrink-0">
                  <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">Eliminar usuario</h2>
                  <p className="text-sm text-muted-foreground">Esta acción no se puede deshacer.</p>
                </div>
                <div className="px-6 py-5 flex-1">
                  <p className="text-sm">
                    ¿Seguro que quieres eliminar a <strong>{modal.row.nombre}</strong> ({modal.row.correo})
                    del sistema? Perderá acceso inmediatamente.
                  </p>
                </div>
                <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
                  <Button variant="secondary" onClick={() => setModal(null)}>Cancelar</Button>
                  <Button variant="danger" iconLeft={<Icon name="trash-2" size={15} />}
                    onClick={() => {
                      setData(d => d.filter(r => r.id !== modal.row.id))
                      showToast(`${modal.row.nombre} eliminado del sistema`)
                      setModal(null)
                    }}>
                    Eliminar
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Profile modal */}
      {profileOpen && (
        <ProfileModal
          onClose={() => setProfile(false)}
          onSave={msg => showToast(msg)}
        />
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed right-6 bottom-6 z-[200] pointer-events-none">
          <div className={cn(
            'flex items-center gap-2.5 px-4 py-3 rounded-md shadow-lg text-sm text-white',
            toast.kind === 'error' ? 'bg-destructive-900' : 'bg-primary-800',
          )}>
            <Icon name={toast.kind === 'error' ? 'triangle-alert' : 'check'} size={16} />
            {toast.text}
          </div>
        </div>
      )}
    </div>
  )
}

// ── Export ─────────────────────────────────────────────────────────────────
export function UsuariosPage() {
  return (
    <AppLayout activeNav="usuarios">
      <UsuariosContent />
    </AppLayout>
  )
}
