import React, { useState, useMemo, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { AppLayout } from '@/components/layout/AppLayout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Icon } from '@/components/ui/icon'
import { cn } from '@/lib/utils'
import type { Usuario } from '@/features/usuarios/types'
import { useUsuarios } from '@/hooks/useUsuarios'
import { sendResetPassword } from '@/features/usuarios/usuariosService'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { TrialBlockModal } from '@/components/shared/TrialBlockModal'
import { ProfileModal } from '@/components/shared/ProfileModal'
import { useRole } from '@/hooks/useRole'

// ── Types ──────────────────────────────────────────────────────────────────
type Rol = 'Administrador' | 'Operario' | 'Colaborador'

type ModalState =
  | { kind: 'new' }
  | { kind: 'edit'; row: Usuario }
  | { kind: 'rol'; row: Usuario }
  | { kind: 'delete'; row: Usuario }

// ── Constants ──────────────────────────────────────────────────────────────
const TODAY = new Date().toISOString().split('T')[0]
const ROLES: Rol[] = ['Administrador', 'Operario', 'Colaborador']

const ROLE_DESCRIPTIONS: Record<Rol, string> = {
  'Administrador': 'Acceso total a inventarios, operaciones y administración.',
  'Operario':      'Registra animales, producción, salud e insumos en campo.',
  'Colaborador':  'Puede consultar todos los módulos pero no editar.',
}

const INVITE_ROLE_DESCRIPTIONS: Record<Rol, string> = {
  'Administrador': 'Acceso total a la plataforma y gestión de usuarios.',
  'Operario':      'Registra animales, producción, salud e insumos en campo.',
  'Colaborador':  'Solo puede consultar información, sin modificar datos.',
}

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

function fmtDateTime(iso: string, now: Date): { abs: string; rel: string } | null {
  if (!iso) return null
  const dt = new Date(iso)
  if (isNaN(dt.getTime())) return null
  const diffMs  = now.getTime() - dt.getTime()
  const diffMin = Math.floor(diffMs / 60000)
  const diffH   = diffMs / 3600000
  const day = String(dt.getDate()).padStart(2, '0')
  const mo  = String(dt.getMonth() + 1).padStart(2, '0')
  const yr  = dt.getFullYear()
  const hh  = String(dt.getHours()).padStart(2, '0')
  const mm  = String(dt.getMinutes()).padStart(2, '0')
  const abs = `${day}/${mo}/${yr} · ${hh}:${mm}`
  let rel = ''
  if (diffMin < 1)        rel = 'ahora mismo'
  else if (diffMin < 60)  rel = `hace ${diffMin} min`
  else if (diffH < 24)    rel = `hace ${Math.floor(diffH)} h`
  else if (diffH < 720)   rel = `hace ${Math.floor(diffH / 24)} d`
  else                    rel = 'hace meses'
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
    'Colaborador':  'bg-muted text-muted-foreground border-border',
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
    'Colaborador':  'bg-muted-foreground/30',
  }
  const fg: Record<Rol, string> = {
    'Administrador': 'text-white',
    'Operario':      'text-white',
    'Colaborador':  'text-foreground',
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
function getCurrentUserUuid(): string {
  try {
    const t = localStorage.getItem('tc_access')
           ?? sessionStorage.getItem('tc_access')
    if (!t) return ''
    return JSON.parse(atob(t.split('.')[1])).user_id ?? ''
  } catch { return '' }
}

type RowAction = 'edit' | 'rol' | 'password' | 'toggle' | 'delete'

function RowMenu({ row, onAction }: {
  row: Usuario
  onAction: (kind: RowAction, row: Usuario) => void
}) {
  const isSelf = row._uuid === getCurrentUserUuid()
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState({ top: 0, right: 0 })
  const btnRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const handleOpen = () => {
    if (btnRef.current) {
      const r = btnRef.current.getBoundingClientRect()
      setPos({ top: r.bottom + 4, right: window.innerWidth - r.right })
    }
    setOpen(o => !o)
  }

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (
        btnRef.current && !btnRef.current.contains(e.target as Node) &&
        menuRef.current && !menuRef.current.contains(e.target as Node)
      ) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const fire = (kind: RowAction) => { setOpen(false); onAction(kind, row) }

  const itemCls = 'flex items-center gap-2 w-full px-3 py-2 text-sm text-foreground hover:bg-muted transition-colors duration-[120ms] cursor-pointer text-left'

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        title="Acciones"
        onClick={handleOpen}
        className="w-8 h-8 rounded-md inline-flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-[120ms] cursor-pointer"
      >
        <Icon name="ellipsis-vertical" size={16} />
      </button>

      {open && (
        <div
          ref={menuRef}
          className="fixed z-[200] min-w-[196px] bg-card border border-border rounded-md shadow-lg py-1 overflow-hidden"
          style={{ top: pos.top, right: pos.right }}
        >
          <button className={itemCls} onClick={() => fire('edit')}>
            <Icon name="pencil" size={15} /> Editar usuario
          </button>
          {!isSelf && (
            <button className={itemCls} onClick={() => fire('rol')}>
              <Icon name="shield" size={15} /> Cambiar rol
            </button>
          )}
          <button className={itemCls} onClick={() => fire('password')}>
            <Icon name="key-round" size={15} /> Restablecer contraseña
          </button>
          {!isSelf && (
            <button className={itemCls} onClick={() => fire('toggle')}>
              <Icon name="power" size={15} /> {row.activo ? 'Desactivar' : 'Activar'}
            </button>
          )}
          {!isSelf && (
            <>
              <div className="my-1 border-t border-border" />
              <button
                className={cn(itemCls, 'text-destructive-700 hover:bg-destructive-100')}
                onClick={() => fire('delete')}
              >
                <Icon name="trash-2" size={15} /> Eliminar
              </button>
            </>
          )}
        </div>
      )}
    </>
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

function UsuarioForm({ title, sub, initial, onCancel, onSave, now }: {
  title: string; sub: string; initial?: Usuario
  onCancel: () => void; onSave: (u: Usuario) => void
  now: Date
}) {
  const [d, setD] = useState<UsuarioDraft>(() => initial ?? {
    _uuid: '', id: '', nombre: '', rol: 'Operario', correo: '', telefono: '',
    cargo: '', activo: true, ultimoAcceso: '', ingreso: new Date().toISOString().slice(0, 10),
    farm_name: '', documento: '', direccion: '', avatar: null,
  })
  const set = (k: keyof UsuarioDraft, v: string | boolean) => setD(p => ({ ...p, [k]: v }))
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.correo)
  const valid   = d.id.trim() && d.nombre.trim().length >= 2 && emailOk && d.rol

  const ua = d.ultimoAcceso ? fmtDateTime(d.ultimoAcceso, now) : null

  return (
    <>
      <div className="px-6 py-5 border-b border-border shrink-0">
        <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">{title}</h2>
        <p className="text-sm text-muted-foreground">{sub}</p>
      </div>
      <div className="px-6 py-5 overflow-y-auto flex-1">
        <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">

          {/* Fila 1 */}
          <Field label="Nombre completo">
            <input className={fldCls} placeholder="Ej. Carlos Mejía"
              value={d.nombre} onChange={e => set('nombre', e.target.value)} />
          </Field>

          <Field label="Cargo en la finca">
            <input className={fldCls} placeholder="Ej. Veterinario, Capataz"
              value={d.cargo} onChange={e => set('cargo', e.target.value)} />
          </Field>

          {/* Fila 2 */}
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

          {/* Fila 3 */}
          <Field label="ID">
            <input className={fldCls} placeholder="USR-010"
              value={d.id} onChange={e => set('id', e.target.value.toUpperCase())} />
          </Field>

          <Field label="Rol">
            <div className="flex flex-col gap-1.5">
              <div className="relative">
                <select value={d.rol} onChange={e => set('rol', e.target.value as Rol)}
                  className={cn(fldCls, 'appearance-none pr-8 cursor-pointer')}>
                  {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
                </select>
                <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
                  <Icon name="chevron-down" size={14} />
                </span>
              </div>
              <span className="text-xs text-muted-foreground">{ROLE_DESCRIPTIONS[d.rol]}</span>
            </div>
          </Field>

          {/* Fila 4 */}
          <Field label="Fecha de ingreso">
            <input className={fldCls} type="date" max={TODAY}
              value={d.ingreso} onChange={e => set('ingreso', e.target.value)} />
          </Field>

          <Field label="Último acceso">
            <input
              className={cn(fldCls, 'bg-muted text-muted-foreground cursor-not-allowed')}
              disabled value={ua ? ua.abs : '—'} readOnly />
          </Field>

          {/* Estado — col completo */}
          <div className="col-span-2">
            <Field label="Estado">
              <div className="relative w-full">
                <select value={d.activo ? '1' : '0'}
                  onChange={e => set('activo', e.target.value === '1')}
                  className={cn(fldCls, 'appearance-none pr-8 cursor-pointer')}>
                  <option value="1">Activo</option>
                  <option value="0">Inactivo</option>
                </select>
                <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
                  <Icon name="chevron-down" size={14} />
                </span>
              </div>
            </Field>
          </div>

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
    cargo: '',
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
          <div className="col-span-2">
            <Field label="Cargo en la finca">
              <input className={fldCls} placeholder="Ej. Veterinario, Capataz, Obrero"
                value={d.cargo} onChange={e => set('cargo', e.target.value)} />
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
            <input className={fldCls} type="date" max={TODAY}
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
            _uuid: '',
            id: autoId,
            nombre: d.nombre,
            rol: d.rol,
            correo: d.correo,
            telefono: d.telefono,
            cargo: d.cargo,
            activo: d.activo,
            ultimoAcceso: '',
            ingreso: d.ingreso,
            farm_name: '', documento: '', direccion: '', avatar: null,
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
  const { isAdmin } = useRole()
  const { isBlocked } = useTrialGuard()
  const [blockModal, setBlockModal] = useState(false)
  const guard = (action: () => void) => { if (isBlocked) { setBlockModal(true); return } action() }
  const { usuarios: data, loading, error: fetchError, invite, update, remove } = useUsuarios()
  const [query, setQuery]         = useState('')
  const [rolFilter, setRolFilter] = useState('all')
  const [estadoFilter, setEstado] = useState('all')
  const [sortKey, setSortKey]     = useState<keyof Usuario>('nombre')
  const [sortDir, setSortDir]     = useState<'asc' | 'desc'>('asc')
  const [modal, setModal]         = useState<ModalState | null>(null)
  const [profileOpen, setProfile] = useState(false)
  const [toast, setToast]         = useState<{ text: string; kind: 'ok' | 'error' } | null>(null)
  const [filtersOpen, setFilters] = useState(false)
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(id)
  }, [])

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
    lect:  data.filter(r => r.rol === 'Colaborador').length,
  }), [data])

  if (loading) return <div className="p-6 text-sm text-muted-foreground">Cargando usuarios…</div>
  if (fetchError) return <div className="p-6 text-sm text-destructive">Error al cargar: {fetchError}</div>

  const hasFilter = !!(query || rolFilter !== 'all' || estadoFilter !== 'all')
  const clearAll  = () => { setQuery(''); setRolFilter('all'); setEstado('all') }

  const handleRowAction = async (kind: RowAction, row: Usuario) => {
    if (kind === 'edit')   return guard(() => setModal({ kind: 'edit', row }))
    if (kind === 'rol')    return guard(() => setModal({ kind: 'rol', row }))
    if (kind === 'delete') return guard(() => setModal({ kind: 'delete', row }))
    if (kind === 'toggle') {
      try {
        await update({ ...row, activo: !row.activo })
        showToast(`${row.nombre} ${!row.activo ? 'reactivado' : 'desactivado'}`)
      }
      catch (e) { showToast(e instanceof Error ? e.message : String(e), 'error') }
    }
    if (kind === 'password') {
      try {
        await sendResetPassword(row._uuid)
        showToast(`Enlace enviado a ${row.correo}`)
      }
      catch (e) { showToast(e instanceof Error ? e.message : String(e), 'error') }
    }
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
    { label: 'Colaborador',    count: kpis.lect,  active: rolFilter === 'Colaborador',  onClick: () => setRolFilter(rolFilter === 'Colaborador' ? 'all' : 'Colaborador') },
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
            onClick={() => guard(() => setModal({ kind: 'new' }))}>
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
          const ua = r.ultimoAcceso ? fmtDateTime(r.ultimoAcceso, now) : null
          return (
            <div key={r._uuid} className={cn(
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
                {isAdmin && <RowMenu row={r} onAction={handleRowAction} />}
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
                const ua = r.ultimoAcceso ? fmtDateTime(r.ultimoAcceso, now) : null
                return (
                  <tr key={r._uuid} className={cn(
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
                      {isAdmin && <RowMenu row={r} onAction={handleRowAction} />}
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
      {modal && createPortal(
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
                onSave={async u => {
                  try { await invite(u); setModal(null); showToast(`${u.nombre} invitado — se le envió un email`) }
                  catch (e) { showToast(e instanceof Error ? e.message : String(e), 'error') }
                }}
              />
            )}
            {modal.kind === 'edit' && (
              <UsuarioForm
                title={`Editar ${modal.row.nombre}`}
                sub="Modifica los datos del usuario."
                initial={modal.row}
                onCancel={() => setModal(null)}
                now={now}
                onSave={async u => {
                  try { await update(u); setModal(null); showToast(`${u.nombre} actualizado`) }
                  catch (e) { showToast(e instanceof Error ? e.message : String(e), 'error') }
                }}
              />
            )}
            {modal.kind === 'rol' && (
              <ChangeRoleForm
                row={modal.row}
                onCancel={() => setModal(null)}
                onSave={async u => {
                  try { await update(u); setModal(null); showToast(`${u.nombre} ahora es ${u.rol}`) }
                  catch (e) { showToast(e instanceof Error ? e.message : String(e), 'error') }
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
                    onClick={async () => {
                      try { await remove(modal.row._uuid); setModal(null); showToast(`${modal.row.nombre} eliminado`) }
                      catch (e) { showToast(e instanceof Error ? e.message : String(e), 'error') }
                    }}>
                    Eliminar
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
      , document.body)}

      {/* Profile modal */}
      {profileOpen && (
        <ProfileModal
          onClose={() => setProfile(false)}
          onSave={(msg, kind) => showToast(msg, kind)}
        />
      )}

      {blockModal && <TrialBlockModal onClose={() => setBlockModal(false)} />}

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
