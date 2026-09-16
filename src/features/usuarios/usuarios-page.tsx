import React, { useState, useMemo, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { AppLayout } from '@/components/layout/AppLayout'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Icon } from '@/components/ui/icon'
import { cn } from '@/lib/utils'
import type { Usuario } from '@/features/usuarios/types'
import { useUsuarios } from '@/hooks/useUsuarios'
import { sendResetPassword } from '@/features/usuarios/usuariosService'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { TrialBlockModal } from '@/components/shared/TrialBlockModal'
import { PastDueModal } from '@/components/shared/PastDueModal'
import { useRole } from '@/hooks/useRole'
import { useTenantStatus } from '@/hooks/useTenantStatus'
import { allowsCollaboratorRole, userLimitForPlan } from '@/lib/plan'

// ── Types ──────────────────────────────────────────────────────────────────
type Rol = 'Administrador' | 'Operario' | 'Colaborador'

interface DateRangeFilter {
  from: string
  to: string
}
type ColFilterVal = string | string[] | DateRangeFilter | null
type FilterKind = 'text' | 'daterange' | 'multi'

type ModalState =
  | { kind: 'new' }
  | { kind: 'edit'; row: Usuario }
  | { kind: 'rol'; row: Usuario }
  | { kind: 'delete'; row: Usuario }
  | { kind: 'deactivate'; row: Usuario }
  | { kind: 'creds'; email: string; temp_password: string }

// ── Constants ──────────────────────────────────────────────────────────────
const TODAY = new Date().toISOString().split('T')[0]
const ROLES: Rol[] = ['Administrador', 'Operario', 'Colaborador']

const ROLE_DESCRIPTIONS: Record<Rol, string> = {
  Administrador: 'Acceso total a inventarios, operaciones y administración.',
  Operario: 'Registra animales, producción, salud e insumos en campo.',
  Colaborador: 'Puede consultar todos los módulos pero no editar.',
}

const INVITE_ROLE_DESCRIPTIONS: Record<Rol, string> = {
  Administrador: 'Acceso total a la plataforma y gestión de usuarios.',
  Operario: 'Registra animales, producción, salud e insumos en campo.',
  Colaborador: 'Solo puede consultar información, sin modificar datos.',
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
  const diffMs = now.getTime() - dt.getTime()
  const diffMin = Math.floor(diffMs / 60000)
  const diffH = diffMs / 3600000
  const day = String(dt.getDate()).padStart(2, '0')
  const mo = String(dt.getMonth() + 1).padStart(2, '0')
  const yr = dt.getFullYear()
  const hh = String(dt.getHours()).padStart(2, '0')
  const mm = String(dt.getMinutes()).padStart(2, '0')
  const abs = `${day}/${mo}/${yr} · ${hh}:${mm}`
  const rel =
    diffMin < 1
      ? 'ahora mismo'
      : diffMin < 60
        ? `hace ${diffMin} min`
        : diffH < 24
          ? `hace ${Math.floor(diffH)} h`
          : diffH < 720
            ? `hace ${Math.floor(diffH / 24)} d`
            : 'hace meses'
  return { abs, rel }
}

function nextUsrId(existingIds: string[]) {
  const nums = existingIds.map((id) => {
    const m = id.match(/USR-(\d+)/)
    return m ? parseInt(m[1], 10) : 0
  })
  const max = nums.length ? Math.max(...nums) : 0
  return `USR-${String(max + 1).padStart(3, '0')}`
}

// ── RolePill ───────────────────────────────────────────────────────────────
function RolePill({ value }: { value: Rol }) {
  const cls: Record<Rol, string> = {
    Administrador: 'bg-primary-100 text-primary-800 border-primary-200',
    Operario: 'bg-accent-100 text-accent-700 border-accent-200',
    Colaborador: 'bg-muted text-muted-foreground border-border',
  }
  return (
    <span
      className={cn(
        'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap',
        cls[value],
      )}
    >
      {value}
    </span>
  )
}

// ── StateDot ───────────────────────────────────────────────────────────────
function StateDot({ active }: { active: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap">
      <span
        className={cn(
          'w-2 h-2 rounded-full shrink-0',
          active ? 'bg-success-500' : 'bg-muted-foreground/40',
        )}
      />
      <span className={active ? 'text-success-foreground' : 'text-muted-foreground'}>
        {active ? 'Activo' : 'Inactivo'}
      </span>
    </span>
  )
}

// ── UserAvatar ─────────────────────────────────────────────────────────────
function UserAvatar({ nombre, rol }: { nombre: string; rol: Rol }) {
  const bg: Record<Rol, string> = {
    Administrador: 'bg-primary-600',
    Operario: 'bg-accent-500',
    Colaborador: 'bg-muted-foreground/30',
  }
  const fg: Record<Rol, string> = {
    Administrador: 'text-white',
    Operario: 'text-white',
    Colaborador: 'text-foreground',
  }
  return (
    <span
      className={cn(
        'w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-sm font-semibold select-none',
        bg[rol],
        fg[rol],
      )}
    >
      {initialsFrom(nombre)}
    </span>
  )
}

// ── RowMenu ────────────────────────────────────────────────────────────────
function getCurrentUserUuid(): string {
  try {
    const t = localStorage.getItem('tc_access') ?? sessionStorage.getItem('tc_access')
    if (!t) return ''
    return JSON.parse(atob(t.split('.')[1])).user_id ?? ''
  } catch {
    return ''
  }
}

function getCurrentUserRole(): string {
  try {
    const t = localStorage.getItem('tc_access') ?? sessionStorage.getItem('tc_access')
    if (!t) return ''
    return JSON.parse(atob(t.split('.')[1])).role ?? ''
  } catch {
    return ''
  }
}

type RowAction = 'edit' | 'rol' | 'password' | 'toggle' | 'delete'

function RowMenu({
  row,
  onAction,
}: {
  row: Usuario
  onAction: (kind: RowAction, row: Usuario) => void
}) {
  const isSelf = row._uuid === getCurrentUserUuid()
  const isOtherAdmin = !isSelf && row.rol === 'Administrador' && getCurrentUserRole() === 'admin'
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState({ top: 0, right: 0 })
  const btnRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const handleOpen = () => {
    if (btnRef.current) {
      const r = btnRef.current.getBoundingClientRect()
      setPos({ top: r.bottom + 4, right: window.innerWidth - r.right })
    }
    setOpen((o) => !o)
  }

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (
        btnRef.current &&
        !btnRef.current.contains(e.target as Node) &&
        menuRef.current &&
        !menuRef.current.contains(e.target as Node)
      )
        setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const fire = (kind: RowAction) => {
    setOpen(false)
    onAction(kind, row)
  }

  const itemCls =
    'flex items-center gap-2 w-full px-3 py-2 text-sm text-foreground hover:bg-muted transition-colors duration-[120ms] cursor-pointer text-left'

  if (isSelf) {
    return (
      <button
        type="button"
        title="Editar mi perfil"
        onClick={() => onAction('edit', row)}
        className="w-8 h-8 rounded-md inline-flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-[120ms] cursor-pointer"
      >
        <Icon name="pencil" size={15} />
      </button>
    )
  }

  if (isOtherAdmin) {
    return (
      <button
        type="button"
        title="Restablecer contraseña"
        onClick={() => onAction('password', row)}
        className="w-8 h-8 rounded-md inline-flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-[120ms] cursor-pointer"
      >
        <Icon name="key-round" size={15} />
      </button>
    )
  }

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
          <button className={itemCls} onClick={() => fire('rol')}>
            <Icon name="shield" size={15} /> Cambiar rol
          </button>
          <button className={itemCls} onClick={() => fire('password')}>
            <Icon name="key-round" size={15} /> Restablecer contraseña
          </button>
          <button className={itemCls} onClick={() => fire('toggle')}>
            <Icon name="power" size={15} /> {row.activo ? 'Desactivar' : 'Activar'}
          </button>
          <>
            <div className="my-1 border-t border-border" />
            <button
              className={cn(itemCls, 'text-destructive-700 hover:bg-destructive-100')}
              onClick={() => fire('delete')}
            >
              <Icon name="trash-2" size={15} /> Eliminar
            </button>
          </>
        </div>
      )}
    </>
  )
}

// ── Field ──────────────────────────────────────────────────────────────────
const fldCls =
  'w-full h-[38px] px-3 border border-border rounded-md text-sm text-foreground bg-card transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring'
const lblCls = 'text-xs font-semibold text-muted-foreground'

function Field({
  label,
  children,
  required = false,
}: {
  label: string
  children: React.ReactNode
  required?: boolean
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className={lblCls}>
        {label}
        {required && <span className="text-destructive ml-0.5">*</span>}
      </label>
      {children}
    </div>
  )
}

// ── UsuarioForm (edit only) ────────────────────────────────────────────────
type UsuarioDraft = Omit<Usuario, 'activo'> & { activo: boolean }

function UsuarioForm({
  title,
  sub,
  initial,
  onCancel,
  onSave,
  now,
  isSelf = false,
  noColaborador = false,
}: {
  title: string
  sub: string
  initial?: Usuario
  onCancel: () => void
  onSave: (u: Usuario) => void
  now: Date
  isSelf?: boolean
  noColaborador?: boolean
}) {
  const [d, setD] = useState<UsuarioDraft>(
    () =>
      initial ?? {
        _uuid: '',
        id: '',
        nombre: '',
        rol: 'Operario',
        correo: '',
        telefono: '',
        position: '',
        activo: true,
        ultimoAcceso: '',
        ingreso: new Date().toISOString().slice(0, 10),
        farm_name: '',
        nit: '',
        documento: '',
        company_direction: '',
        avatar: null,
      },
  )
  const set = (k: keyof UsuarioDraft, v: string | boolean) => setD((p) => ({ ...p, [k]: v }))
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.correo)
  const valid = d.id.trim() && d.nombre.trim().length >= 2 && emailOk && d.rol
  const isDirty =
    !initial ||
    d.nombre !== initial.nombre ||
    d.correo !== initial.correo ||
    d.telefono !== initial.telefono ||
    d.position !== initial.position ||
    d.rol !== initial.rol ||
    d.activo !== initial.activo ||
    d.ingreso !== initial.ingreso ||
    d.documento !== initial.documento ||
    d.company_direction !== initial.company_direction

  const ua = d.ultimoAcceso ? fmtDateTime(d.ultimoAcceso, now) : null

  return (
    <>
      <div className="px-6 py-5 border-b border-border shrink-0">
        <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">{title}</h2>
        <p className="text-sm text-muted-foreground">{sub}</p>
      </div>
      <div className="px-6 py-5 overflow-y-auto flex-1">
        <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
          {/* Row 1: ID | Cargo */}
          <Field label="ID" required>
            <input
              className={cn(fldCls, 'bg-muted text-muted-foreground cursor-not-allowed font-mono')}
              value={d.id}
              disabled
              readOnly
            />
          </Field>
          <Field label="Cargo en la finca">
            <input
              className={fldCls}
              placeholder="Ej. Veterinario, Gerente General"
              value={d.position}
              onChange={(e) => set('position', e.target.value)}
            />
          </Field>

          {/* Row 2: Nombre completo (2 cols) */}
          <div className="col-span-2">
            <Field label="Nombre completo" required>
              <input
                className={fldCls}
                placeholder="Ej. Carlos Mejía"
                value={d.nombre}
                onChange={(e) => set('nombre', e.target.value)}
              />
            </Field>
          </div>

          {/* Row 3: Rol | Estado */}
          <Field label="Rol" required>
            <div className="flex flex-col gap-1.5">
              {isSelf ? (
                <input
                  className={cn(fldCls, 'bg-muted text-muted-foreground cursor-not-allowed')}
                  value={d.rol}
                  disabled
                  readOnly
                />
              ) : (
                <DropSelect
                  value={d.rol}
                  onChange={(v) => set('rol', v as Rol)}
                  options={ROLES.filter((r) => !noColaborador || r !== 'Colaborador').map((r) => ({
                    value: r,
                    label: r,
                  }))}
                />
              )}
              <span className="text-xs text-muted-foreground">
                {isSelf ? 'No puedes cambiar tu propio rol.' : ROLE_DESCRIPTIONS[d.rol as Rol]}
              </span>
            </div>
          </Field>
          <Field label="Estado" required>
            {isSelf ? (
              <input
                className={cn(fldCls, 'bg-muted text-muted-foreground cursor-not-allowed')}
                value={d.activo ? 'Activo' : 'Inactivo'}
                disabled
                readOnly
              />
            ) : (
              <DropSelect
                value={d.activo ? '1' : '0'}
                onChange={(v) => set('activo', v === '1')}
                options={[
                  { value: '1', label: 'Activo' },
                  { value: '0', label: 'Inactivo' },
                ]}
              />
            )}
          </Field>

          {/* Row 4: Correo | Teléfono */}
          <Field label="Correo electrónico" required>
            <div className="flex flex-col gap-1">
              <input
                className={cn(fldCls, !emailOk && d.correo.length > 0 && 'border-destructive')}
                type="email"
                placeholder="usuario@terracore.co"
                value={d.correo}
                onChange={(e) => set('correo', e.target.value)}
              />
              {!emailOk && d.correo.length > 0 && (
                <span className="text-xs text-destructive-700">Correo inválido.</span>
              )}
            </div>
          </Field>
          <Field label="Teléfono">
            <input
              className={fldCls}
              placeholder="+57 300 000 0000"
              value={d.telefono}
              onChange={(e) => set('telefono', e.target.value)}
            />
          </Field>

          {/* Row 5: Documento | Fecha ingreso */}
          <Field label="Documento de identidad">
            <input
              className={fldCls}
              placeholder="Ej. 1.032.000.000"
              value={d.documento}
              onChange={(e) => set('documento', e.target.value)}
            />
          </Field>

          {/* Row 6: Fecha ingreso | Último acceso */}
          <Field label="Fecha de ingreso" required>
            <DatePickerInput value={d.ingreso} onChange={(v) => set('ingreso', v)} max={TODAY} />
          </Field>
          <Field label="Último acceso">
            <input
              className={cn(fldCls, 'bg-muted text-muted-foreground cursor-not-allowed')}
              disabled
              value={ua ? ua.abs : '—'}
              readOnly
            />
          </Field>
        </div>
        <p className="mt-3 text-xs text-muted-foreground flex items-center gap-1">
          <span className="text-destructive font-medium">*</span> Los campos marcados con asterisco
          son obligatorios.
        </p>
      </div>
      <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
        <Button variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button
          variant="primary"
          disabled={!valid || !isDirty}
          onClick={() => valid && isDirty && onSave({ ...d, rol: d.rol as Rol })}
        >
          Guardar
        </Button>
      </div>
    </>
  )
}

// ── InviteForm ─────────────────────────────────────────────────────────────
function InviteForm({
  existingIds,
  onCancel,
  onSave,
  noColaborador = false,
  tenantCompanyDirection = '',
}: {
  existingIds: string[]
  onCancel: () => void
  onSave: (u: Usuario) => void
  noColaborador?: boolean
  tenantCompanyDirection?: string
}) {
  const autoId = useMemo(() => nextUsrId(existingIds), [existingIds])
  const [d, setD] = useState({
    nombre: '',
    rol: 'Operario' as Rol,
    correo: '',
    telefono: '',
    position: '',
    activo: true,
    ingreso: new Date().toISOString().slice(0, 10),
  })
  const set = <K extends keyof typeof d>(k: K, v: (typeof d)[K]) => setD((p) => ({ ...p, [k]: v }))
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.correo)
  const valid = d.nombre.trim().length >= 2 && emailOk

  return (
    <>
      <div className="px-6 py-5 border-b border-border shrink-0">
        <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">
          Invitar nuevo usuario
        </h2>
        <p className="text-sm text-muted-foreground">
          Se enviará un correo con instrucciones de acceso.
        </p>
      </div>
      <div className="px-6 py-5 overflow-y-auto flex-1">
        <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
          {/* Row 1: ID | Rol */}
          <Field label="ID" required>
            <input
              className={cn(fldCls, 'bg-muted text-muted-foreground cursor-not-allowed font-mono')}
              value={autoId}
              disabled
              readOnly
            />
          </Field>
          <Field label="Rol" required>
            <div className="flex flex-col gap-1.5">
              <DropSelect
                value={d.rol}
                onChange={(v) => set('rol', v as Rol)}
                options={ROLES.filter((r) => !noColaborador || r !== 'Colaborador').map((r) => ({
                  value: r,
                  label: r,
                }))}
              />
              <span className="text-xs text-muted-foreground">
                {INVITE_ROLE_DESCRIPTIONS[d.rol]}
              </span>
            </div>
          </Field>

          {/* Row 2: Nombre completo (2 cols) */}
          <div className="col-span-2">
            <Field label="Nombre completo" required>
              <input
                className={fldCls}
                placeholder="Ej. Carlos Mejía"
                value={d.nombre}
                onChange={(e) => set('nombre', e.target.value)}
              />
            </Field>
          </div>

          {/* Row 3: Cargo | Estado */}
          <Field label="Cargo en la finca">
            <input
              className={fldCls}
              placeholder="Ej. Veterinario, Gerente"
              value={d.position}
              onChange={(e) => set('position', e.target.value)}
            />
          </Field>
          <Field label="Estado" required>
            <DropSelect
              value={d.activo ? '1' : '0'}
              onChange={(v) => set('activo', v === '1')}
              options={[
                { value: '1', label: 'Activo' },
                { value: '0', label: 'Inactivo' },
              ]}
            />
          </Field>

          {/* Row 4: Correo | Teléfono */}
          <Field label="Correo electrónico" required>
            <div className="flex flex-col gap-1">
              <input
                className={cn(fldCls, !emailOk && d.correo.length > 0 && 'border-destructive')}
                type="email"
                placeholder="usuario@terracore.co"
                value={d.correo}
                onChange={(e) => set('correo', e.target.value)}
              />
              {!emailOk && d.correo.length > 0 && (
                <span className="text-xs text-destructive-700">Correo inválido.</span>
              )}
            </div>
          </Field>
          <Field label="Teléfono">
            <input
              className={fldCls}
              placeholder="+57 300 000 0000"
              value={d.telefono}
              onChange={(e) => set('telefono', e.target.value)}
            />
          </Field>

          {/* Row 5: Fecha de ingreso | Último acceso */}
          <Field label="Fecha de ingreso" required>
            <input
              className={fldCls}
              type="date"
              max={TODAY}
              value={d.ingreso}
              onChange={(e) => set('ingreso', e.target.value)}
            />
          </Field>
          <Field label="Último acceso">
            <input
              className={cn(fldCls, 'bg-muted text-muted-foreground cursor-not-allowed')}
              disabled
              value="—"
              readOnly
            />
          </Field>
        </div>
        <p className="mt-3 text-xs text-muted-foreground flex items-center gap-1">
          <span className="text-destructive font-medium">*</span> Los campos marcados con asterisco
          son obligatorios.
        </p>
      </div>
      <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
        <Button variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button
          variant="primary"
          disabled={!valid}
          onClick={() =>
            valid &&
            onSave({
              _uuid: '',
              id: autoId,
              nombre: d.nombre,
              rol: d.rol,
              correo: d.correo,
              telefono: d.telefono,
              position: d.position,
              activo: d.activo,
              ultimoAcceso: '',
              ingreso: d.ingreso,
              farm_name: '',
              nit: '',
              documento: '',
              company_direction: tenantCompanyDirection,
              avatar: null,
            })
          }
        >
          Guardar
        </Button>
      </div>
    </>
  )
}

// ── ChangeRoleForm ─────────────────────────────────────────────────────────
function ChangeRoleForm({
  row,
  onCancel,
  onSave,
  noColaborador = false,
}: {
  row: Usuario
  onCancel: () => void
  onSave: (u: Usuario) => void
  noColaborador?: boolean
}) {
  const [rol, setRol] = useState<Rol>(row.rol)
  const changed = rol !== row.rol

  return (
    <>
      <div className="px-6 py-5 border-b border-border shrink-0">
        <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">
          Cambiar rol — {row.nombre}
        </h2>
        <p className="text-sm text-muted-foreground">
          Rol actual: <strong>{row.rol}</strong>
        </p>
      </div>
      <div className="px-6 py-5 overflow-y-auto flex-1 space-y-2.5">
        {ROLES.filter((r) => !noColaborador || r !== 'Colaborador').map((r) => (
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
            <input
              type="radio"
              name="rol"
              checked={rol === r}
              onChange={() => setRol(r)}
              className="mt-0.5 accent-primary"
            />
            <div className="flex-1 min-w-0">
              <div className="mb-1">
                <RolePill value={r} />
              </div>
              <p className="text-xs text-muted-foreground">{ROLE_DESCRIPTIONS[r]}</p>
            </div>
          </label>
        ))}
      </div>
      <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
        <Button variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button
          variant="primary"
          disabled={!changed}
          onClick={() => changed && onSave({ ...row, rol })}
        >
          Asignar nuevo rol
        </Button>
      </div>
    </>
  )
}

// ── DatePickerInput ────────────────────────────────────────────────────────
const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
]
const DAY_NAMES_ES = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sa', 'Do']

function DatePickerInput({
  value,
  onChange,
  max,
}: {
  value: string
  onChange: (v: string) => void
  max?: string
}) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const parsed = value ? new Date(value + 'T12:00:00') : null
  const today = new Date()
  const maxDate = max ? new Date(max + 'T12:00:00') : null
  const [viewYear, setViewYear] = useState(parsed?.getFullYear() ?? today.getFullYear())
  const [viewMonth, setViewMonth] = useState(parsed?.getMonth() ?? today.getMonth())

  const openPicker = () => {
    setRect(triggerRef.current?.getBoundingClientRect() ?? null)
    if (parsed) {
      setViewYear(parsed.getFullYear())
      setViewMonth(parsed.getMonth())
    }
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (
        !(e.target as Element)?.closest('[data-dp-drop]') &&
        !(e.target as Element)?.closest('[data-dp-trigger]')
      )
        setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const prevMonth = () =>
    viewMonth === 0 ? (setViewYear((y) => y - 1), setViewMonth(11)) : setViewMonth((m) => m - 1)
  const nextMonth = () =>
    viewMonth === 11 ? (setViewYear((y) => y + 1), setViewMonth(0)) : setViewMonth((m) => m + 1)

  const firstDow = (new Date(viewYear, viewMonth, 1).getDay() + 6) % 7
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
  const cells: (number | null)[] = [
    ...Array(firstDow).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ]

  const selectDay = (day: number) => {
    const mm = String(viewMonth + 1).padStart(2, '0')
    const dd = String(day).padStart(2, '0')
    onChange(`${viewYear}-${mm}-${dd}`)
    setOpen(false)
  }

  const isSelected = (day: number) =>
    parsed?.getFullYear() === viewYear &&
    parsed?.getMonth() === viewMonth &&
    parsed?.getDate() === day
  const isToday = (day: number) =>
    today.getFullYear() === viewYear && today.getMonth() === viewMonth && today.getDate() === day
  const isDisabled = (day: number) => !!maxDate && new Date(viewYear, viewMonth, day) > maxDate

  const display = parsed
    ? `${String(parsed.getDate()).padStart(2, '0')}/${String(parsed.getMonth() + 1).padStart(2, '0')}/${parsed.getFullYear()}`
    : ''

  return (
    <div className="relative">
      <button
        type="button"
        ref={triggerRef}
        data-dp-trigger=""
        onClick={open ? () => setOpen(false) : openPicker}
        className={cn(
          'w-full h-[38px] px-3 border border-border rounded-md text-sm bg-card text-left flex items-center justify-between',
          'transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring cursor-pointer',
          open && 'border-primary ring-[3px] ring-ring',
        )}
      >
        <span className={display ? 'text-foreground' : 'text-muted-foreground'}>
          {display || 'DD/MM/AAAA'}
        </span>
        <Icon name="calendar" size={15} className="text-muted-foreground shrink-0 ml-2" />
      </button>
      {open &&
        rect &&
        createPortal(
          <div
            data-dp-drop=""
            style={{
              position: 'fixed',
              top: rect.bottom + 4,
              left: rect.left,
              width: 280,
              zIndex: 9999,
            }}
            className="bg-card border border-border rounded-lg shadow-xl overflow-hidden animate-tc-fade-up"
          >
            <div className="flex items-center justify-between px-3 py-2 border-b border-border">
              <button
                type="button"
                onClick={prevMonth}
                className="p-1 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
              >
                <Icon name="chevron-left" size={16} />
              </button>
              <span className="text-sm font-semibold text-foreground select-none">
                {MONTH_NAMES_ES[viewMonth]} {viewYear}
              </span>
              <button
                type="button"
                onClick={nextMonth}
                className="p-1 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
              >
                <Icon name="chevron-right" size={16} />
              </button>
            </div>
            <div className="grid grid-cols-7 px-2 pt-2 pb-0.5">
              {DAY_NAMES_ES.map((d) => (
                <div
                  key={d}
                  className="text-center text-[11px] font-semibold text-muted-foreground py-1 select-none"
                >
                  {d}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 px-2 pb-2 gap-y-0.5">
              {cells.map((day, i) =>
                day === null ? (
                  <div key={`e-${i}`} />
                ) : (
                  <button
                    key={day}
                    type="button"
                    disabled={isDisabled(day)}
                    onMouseDown={() => !isDisabled(day) && selectDay(day)}
                    className={cn(
                      'w-8 h-8 mx-auto rounded-full text-xs font-medium flex items-center justify-center transition-colors duration-[100ms] select-none',
                      isSelected(day) && 'bg-primary text-primary-foreground',
                      !isSelected(day) &&
                        isToday(day) &&
                        'border border-primary text-primary font-semibold',
                      !isSelected(day) &&
                        !isToday(day) &&
                        !isDisabled(day) &&
                        'text-foreground hover:bg-muted cursor-pointer',
                      isDisabled(day) && 'text-muted-foreground/30 cursor-not-allowed',
                    )}
                  >
                    {day}
                  </button>
                ),
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

// ── DropSelect ─────────────────────────────────────────────────────────────
function DropSelect({
  value,
  onChange,
  options,
}: {
  value: string
  onChange: (v: string) => void
  options: Array<{ value: string; label: string }>
}) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const selected = options.find((o) => o.value === value)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (
        !(e.target as Element)?.closest('[data-ds-drop]') &&
        !(e.target as Element)?.closest('[data-ds-trigger]')
      )
        setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  return (
    <div className="relative">
      <button
        type="button"
        ref={triggerRef}
        data-ds-trigger=""
        onClick={() => {
          setRect(triggerRef.current?.getBoundingClientRect() ?? null)
          setOpen((v) => !v)
        }}
        className={cn(
          'h-[38px] w-full px-3 border border-border rounded-md text-sm bg-card text-left flex items-center justify-between gap-2',
          'transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring cursor-pointer',
          open && 'border-primary ring-[3px] ring-ring',
        )}
      >
        <span className="text-foreground">{selected?.label ?? '—'}</span>
        <Icon name="chevron-down" size={14} className="text-muted-foreground shrink-0" />
      </button>
      {open &&
        rect &&
        createPortal(
          <div
            data-ds-drop=""
            style={{
              position: 'fixed',
              top: rect.bottom + 4,
              left: Math.min(rect.left, window.innerWidth - rect.width - 8),
              width: rect.width,
              zIndex: 9999,
            }}
            className="bg-card border border-border rounded-lg shadow-xl overflow-hidden animate-tc-fade-up"
          >
            {options.map((o) => (
              <button
                key={o.value}
                type="button"
                onMouseDown={() => {
                  onChange(o.value)
                  setOpen(false)
                }}
                className={cn(
                  'w-full text-left px-3 py-2 text-sm transition-colors duration-[80ms]',
                  o.value === value
                    ? 'bg-primary text-primary-foreground font-semibold'
                    : 'text-foreground hover:bg-muted',
                )}
              >
                {o.label}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </div>
  )
}

// ── FilterPopover ──────────────────────────────────────────────────────────
const inputPopCls =
  'w-full h-8 px-2.5 text-xs border border-border rounded-md focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring'

function FilterPopover({
  colLabel,
  kind,
  options = [],
  value,
  onChange,
  onClose,
}: {
  colLabel: string
  kind: FilterKind
  options?: string[]
  value: ColFilterVal
  onChange: (v: ColFilterVal) => void
  onClose: () => void
}) {
  const foot = (onClear: () => void) => (
    <div className="flex justify-between border-t border-border pt-2 mt-1">
      <button
        onClick={onClear}
        className="text-xs font-semibold text-muted-foreground px-1.5 py-1 rounded hover:bg-muted cursor-pointer"
      >
        Limpiar
      </button>
      <button
        onClick={onClose}
        className="text-xs font-semibold text-accent px-1.5 py-1 rounded hover:bg-muted cursor-pointer"
      >
        Listo
      </button>
    </div>
  )
  const baseBox =
    'absolute top-full left-0 mt-1.5 z-40 min-w-[220px] bg-card border border-border rounded-md shadow-lg p-2.5 flex flex-col gap-1.5'
  const ttl =
    'text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground px-1.5 pt-1 pb-0.5'

  if (kind === 'text')
    return (
      <div className={baseBox}>
        <p className={ttl}>Contiene</p>
        <input
          autoFocus
          placeholder="Filtrar…"
          value={(value as string) || ''}
          onChange={(e) => onChange(e.target.value)}
          className={inputPopCls}
        />
        {foot(() => onChange(''))}
      </div>
    )
  if (kind === 'daterange') {
    const v = (value as DateRangeFilter) || { from: '', to: '' }
    return (
      <div className={baseBox}>
        <p className={ttl}>Rango de fechas</p>
        <div className="flex flex-col gap-1.5">
          <input
            type="date"
            value={v.from}
            onChange={(e) => onChange({ ...v, from: e.target.value })}
            className={inputPopCls}
          />
          <input
            type="date"
            value={v.to}
            onChange={(e) => onChange({ ...v, to: e.target.value })}
            className={inputPopCls}
          />
        </div>
        {foot(() => onChange({ from: '', to: '' }))}
      </div>
    )
  }
  const sel = Array.isArray(value) ? value : []
  const toggle = (opt: string) =>
    onChange(sel.includes(opt) ? sel.filter((s) => s !== opt) : [...sel, opt])
  return (
    <div className={baseBox}>
      <p className={ttl}>{colLabel}</p>
      <div className="max-h-60 overflow-y-auto flex flex-col">
        {options.map((opt) => (
          <Checkbox
            key={opt}
            checked={sel.includes(opt)}
            onCheckedChange={() => toggle(opt)}
            label={opt}
            className="px-2 py-1.5 rounded-md hover:bg-muted"
          />
        ))}
      </div>
      {foot(() => onChange([]))}
    </div>
  )
}

// ── ThSortable ─────────────────────────────────────────────────────────────
interface ThSortableProps {
  col: string
  label: string
  sortKey: string | null
  sortDir: 'asc' | 'desc'
  onSort: (k: string) => void
  filterKind?: FilterKind
  filterOpts?: string[]
  filterValue: ColFilterVal
  onFilterChange: (col: string, v: ColFilterVal) => void
  openFilter: string | null
  setOpenFilter: (k: string | null) => void
  className?: string
}

function ThSortable({
  col,
  label,
  sortKey,
  sortDir,
  onSort,
  filterKind,
  filterOpts,
  filterValue,
  onFilterChange,
  openFilter,
  setOpenFilter,
  className,
}: ThSortableProps) {
  const isActive = sortKey === col
  const open = openFilter === col
  const hasFilter =
    filterKind &&
    ((filterKind === 'text' && !!filterValue) ||
      (filterKind === 'multi' && Array.isArray(filterValue) && filterValue.length > 0) ||
      (filterKind === 'daterange' &&
        filterValue != null &&
        ((filterValue as DateRangeFilter).from || (filterValue as DateRangeFilter).to)))
  return (
    <th className={cn('bg-muted border-b border-border text-left', className)}>
      <div className="relative inline-flex items-center gap-1 px-4 py-3.5">
        <button
          onClick={() => onSort(col)}
          className={cn(
            'inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors duration-[120ms]',
            isActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {label}
          <span className="inline-flex flex-col text-[9px] leading-[1]">
            <span className={isActive && sortDir === 'asc' ? 'opacity-100' : 'opacity-40'}>▲</span>
            <span className={isActive && sortDir === 'desc' ? 'opacity-100' : 'opacity-40'}>▼</span>
          </span>
        </button>
        {filterKind && (
          <button
            onClick={(e) => {
              e.stopPropagation()
              setOpenFilter(open ? null : col)
            }}
            aria-label={`Filtrar ${label}`}
            className={cn(
              'w-5 h-5 rounded inline-flex items-center justify-center cursor-pointer transition-colors duration-[120ms]',
              hasFilter
                ? 'text-accent bg-accent-100'
                : 'text-muted-foreground hover:bg-border hover:text-foreground',
            )}
          >
            <Icon name="filter" size={13} strokeWidth={1.8} />
          </button>
        )}
        {open && (
          <FilterPopover
            colLabel={label}
            kind={filterKind!}
            options={filterOpts}
            value={filterValue}
            onChange={(v) => onFilterChange(col, v)}
            onClose={() => setOpenFilter(null)}
          />
        )}
      </div>
    </th>
  )
}

// ── CredentialsReveal ─────────────────────────────────────────────────────
function CredentialsReveal({
  email,
  temp_password,
  onClose,
}: {
  email: string
  temp_password: string
  onClose: () => void
}) {
  const [copied, setCopied] = useState(false)
  const [copiedEmail, setCopiedEmail] = useState(false)
  const [copiedPass, setCopiedPass] = useState(false)

  const flash = (set: (v: boolean) => void) => {
    set(true)
    setTimeout(() => set(false), 2000)
  }

  const copyAll = async () => {
    await navigator.clipboard.writeText(`Email: ${email}\nContraseña temporal: ${temp_password}`)
    flash(setCopied)
  }

  return (
    <>
      <div className="px-6 py-5 border-b border-border shrink-0 bg-amber-50">
        <div className="flex items-center gap-3 mb-1">
          <Icon name="key-round" size={20} />
          <h2 className="text-xl font-bold text-foreground tracking-tight">
            Usuario creado exitosamente
          </h2>
        </div>
        <p className="text-sm text-muted-foreground">Guarda estas credenciales antes de cerrar.</p>
      </div>
      <div className="px-6 py-5 flex-1 space-y-4">
        <div className="flex flex-col gap-1.5">
          <label className={lblCls}>Correo electrónico</label>
          <div className="relative">
            <input className={cn(fldCls, 'pr-10 select-all cursor-text')} value={email} readOnly />
            <button
              type="button"
              title="Copiar correo"
              onClick={() => {
                navigator.clipboard.writeText(email)
                flash(setCopiedEmail)
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 cursor-pointer"
            >
              <Icon
                name="copy"
                size={15}
                className={cn(
                  'absolute inset-0 m-auto transition-all duration-200',
                  copiedEmail
                    ? 'opacity-0 scale-75 text-muted-foreground'
                    : 'opacity-100 scale-100 text-muted-foreground hover:text-foreground',
                )}
              />
              <Icon
                name="check"
                size={15}
                className={cn(
                  'absolute inset-0 m-auto transition-all duration-200 text-green-600',
                  copiedEmail ? 'opacity-100 scale-100' : 'opacity-0 scale-75',
                )}
              />
            </button>
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className={lblCls}>Contraseña temporal</label>
          <div className="relative">
            <input
              className={cn(fldCls, 'pr-10 font-mono select-all cursor-text')}
              value={temp_password}
              readOnly
            />
            <button
              type="button"
              title="Copiar contraseña"
              onClick={() => {
                navigator.clipboard.writeText(temp_password)
                flash(setCopiedPass)
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 cursor-pointer"
            >
              <Icon
                name="copy"
                size={15}
                className={cn(
                  'absolute inset-0 m-auto transition-all duration-200',
                  copiedPass
                    ? 'opacity-0 scale-75 text-muted-foreground'
                    : 'opacity-100 scale-100 text-muted-foreground hover:text-foreground',
                )}
              />
              <Icon
                name="check"
                size={15}
                className={cn(
                  'absolute inset-0 m-auto transition-all duration-200 text-green-600',
                  copiedPass ? 'opacity-100 scale-100' : 'opacity-0 scale-75',
                )}
              />
            </button>
          </div>
        </div>
        <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-700">
          <Icon name="info" size={14} />
          <span>
            Comparte estas credenciales por WhatsApp o Telegram. El usuario debe cambiar su
            contraseña al primer inicio de sesión.
          </span>
        </div>
      </div>
      <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
        <Button
          variant="secondary"
          iconLeft={<Icon name={copied ? 'check' : 'copy'} size={15} />}
          onClick={copyAll}
        >
          {copied ? '¡Copiado!' : 'Copiar credenciales'}
        </Button>
        <Button variant="primary" onClick={onClose}>
          Entendido
        </Button>
      </div>
    </>
  )
}

// ── UsuariosContent ────────────────────────────────────────────────────────
function UsuariosContent() {
  const { isAdmin } = useRole()
  const { isBlocked, isReadOnly } = useTrialGuard()
  const planStatus = useTenantStatus()
  const noColaborador = !allowsCollaboratorRole(planStatus)
  const [blockModal, setBlockModal] = useState(false)
  const [pastDueModal, setPastDueModal] = useState(false)
  const guard = (action: () => void) => {
    if (isBlocked) {
      setBlockModal(true)
      return
    }
    if (isReadOnly) {
      setPastDueModal(true)
      return
    }
    action()
  }
  const {
    usuarios: data,
    loading,
    error: fetchError,
    refetch,
    invite,
    update,
    remove,
  } = useUsuarios()
  // Two independent rules that used to share one flag: how many users the plan
  // sells, and whether it sells the Colaborador role at all.
  const userLimit = userLimitForPlan(planStatus)
  const atUserLimit = userLimit !== null && data.length >= userLimit
  const [query, setQuery] = useState('')
  const [rolFilter, setRolFilter] = useState('all')
  const [estadoFilter, setEstado] = useState('all')
  const [sortKey, setSortKey] = useState<string | null>(null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [colFilters, setColFilters] = useState<Record<string, ColFilterVal>>({})
  const [openFilter, setOpenFilter] = useState<string | null>(null)
  const [modal, setModal] = useState<ModalState | null>(null)
  const [toast, setToast] = useState<{
    text: string
    kind: 'ok' | 'error'
  } | null>(null)
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(id)
  }, [])

  const showToast = (text: string, kind: 'ok' | 'error' = 'ok') => {
    setToast({ text, kind })
    setTimeout(() => setToast(null), 3000)
  }

  const filtered = useMemo(() => {
    let rows = [...data]
    const q = query.trim().toLowerCase()
    if (q)
      rows = rows.filter((r) =>
        [r.id, r.nombre, r.rol, r.correo, r.telefono].some((v) => v.toLowerCase().includes(q)),
      )
    if (rolFilter !== 'all') rows = rows.filter((r) => r.rol === rolFilter)
    if (estadoFilter !== 'all') rows = rows.filter((r) => r.activo === (estadoFilter === 'activo'))
    Object.entries(colFilters).forEach(([col, val]) => {
      if (!val || (Array.isArray(val) && !val.length)) return
      if (col === 'id' || col === 'nombre' || col === 'correo' || col === 'position') {
        const v = String(val).toLowerCase()
        rows = rows.filter((r) =>
          String(r[col as keyof Usuario] ?? '')
            .toLowerCase()
            .includes(v),
        )
      } else if (col === 'rol') {
        if (Array.isArray(val)) rows = rows.filter((r) => val.includes(r.rol))
      } else if (col === 'activo') {
        if (Array.isArray(val))
          rows = rows.filter((r) => val.includes(r.activo ? 'Activo' : 'Inactivo'))
      } else if (col === 'ingreso') {
        const rf = val as DateRangeFilter
        if (rf.from) rows = rows.filter((r) => !r.ingreso || r.ingreso >= rf.from)
        if (rf.to) rows = rows.filter((r) => !r.ingreso || r.ingreso <= rf.to)
      } else if (col === 'ultimoAcceso') {
        const rf = val as DateRangeFilter
        if (rf.from) rows = rows.filter((r) => !r.ultimoAcceso || r.ultimoAcceso >= rf.from)
        if (rf.to) rows = rows.filter((r) => !r.ultimoAcceso || r.ultimoAcceso <= rf.to)
      }
    })
    if (sortKey) {
      rows = [...rows].sort((a, b) => {
        const av =
          sortKey === 'activo'
            ? a.activo
              ? 1
              : 0
            : String(a[sortKey as keyof Usuario] ?? '').toLowerCase()
        const bv =
          sortKey === 'activo'
            ? b.activo
              ? 1
              : 0
            : String(b[sortKey as keyof Usuario] ?? '').toLowerCase()
        if (av < bv) return sortDir === 'asc' ? -1 : 1
        if (av > bv) return sortDir === 'asc' ? 1 : -1
        return 0
      })
    }
    return rows
  }, [data, query, rolFilter, estadoFilter, colFilters, sortKey, sortDir])

  const onSort = (key: string) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  const setColFilter = (col: string, val: ColFilterVal) =>
    setColFilters((f) => ({ ...f, [col]: val }))

  const kpis = useMemo(
    () => ({
      total: data.length,
      admin: data.filter((r) => r.rol === 'Administrador').length,
      oper: data.filter((r) => r.rol === 'Operario').length,
      lect: data.filter((r) => r.rol === 'Colaborador').length,
    }),
    [data],
  )

  if (loading) return <div className="p-6 text-sm text-muted-foreground">Cargando usuarios…</div>
  if (fetchError) return <ErrorScreen message={fetchError} onRetry={refetch} />

  const hasFilter = !!(
    query ||
    rolFilter !== 'all' ||
    estadoFilter !== 'all' ||
    Object.values(colFilters).some(
      (v) =>
        v &&
        (Array.isArray(v)
          ? v.length > 0
          : typeof v === 'object'
            ? (v as DateRangeFilter).from || (v as DateRangeFilter).to
            : String(v) !== ''),
    )
  )
  const clearAll = () => {
    setQuery('')
    setRolFilter('all')
    setEstado('all')
    setColFilters({})
  }

  const handleRowAction = async (kind: RowAction, row: Usuario) => {
    if (kind === 'edit') {
      if (row._uuid === getCurrentUserUuid()) {
        window.dispatchEvent(new CustomEvent('tc:open-profile'))
        return
      }
      return guard(() => setModal({ kind: 'edit', row }))
    }
    if (kind === 'rol') return guard(() => setModal({ kind: 'rol', row }))
    if (kind === 'delete') return guard(() => setModal({ kind: 'delete', row }))
    if (kind === 'toggle') {
      if (row.activo) {
        return guard(() => setModal({ kind: 'deactivate', row }))
      }
      try {
        await update({ ...row, activo: true })
        showToast(`${row.nombre} reactivado`)
      } catch (e) {
        showToast(e instanceof Error ? e.message : String(e), 'error')
      }
    }
    if (kind === 'password') {
      try {
        await sendResetPassword(row._uuid)
        showToast(`Enlace enviado a ${row.correo}`)
      } catch (e) {
        showToast(e instanceof Error ? e.message : String(e), 'error')
      }
    }
  }

  const thProps = {
    sortKey,
    sortDir,
    onSort,
    onFilterChange: setColFilter,
    openFilter,
    setOpenFilter,
  }

  const kpiChips = [
    {
      label: 'Total',
      count: kpis.total,
      active: rolFilter === 'all' && estadoFilter === 'all',
      onClick: () => {
        setRolFilter('all')
        setEstado('all')
      },
    },
    {
      label: 'Administrador(es)',
      count: kpis.admin,
      active: rolFilter === 'Administrador',
      onClick: () => setRolFilter(rolFilter === 'Administrador' ? 'all' : 'Administrador'),
    },
    {
      label: 'Operario(s)',
      count: kpis.oper,
      active: rolFilter === 'Operario',
      onClick: () => setRolFilter(rolFilter === 'Operario' ? 'all' : 'Operario'),
    },
    ...(!noColaborador
      ? [
          {
            label: 'Colaborador(es)',
            count: kpis.lect,
            active: rolFilter === 'Colaborador',
            onClick: () => setRolFilter(rolFilter === 'Colaborador' ? 'all' : 'Colaborador'),
          },
        ]
      : []),
  ]

  return (
    <div className="p-4 md:p-6 lg:p-8 space-y-4 md:space-y-6">
      {/* Filter popover backdrop */}
      {openFilter && <div className="fixed inset-0 z-30" onClick={() => setOpenFilter(null)} />}

      {/* Page header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">Usuarios</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Gestiona el equipo que tiene acceso a TerraCore.
          </p>
        </div>
        <Button
          variant="secondary"
          size="md"
          className="w-full justify-center sm:w-auto"
          onClick={() => window.dispatchEvent(new CustomEvent('tc:open-profile'))}
        >
          Mi perfil
        </Button>
      </div>

      {/* KPI strip */}
      <div className="flex flex-wrap gap-2">
        {kpiChips.map((chip) => (
          <button
            key={chip.label}
            onClick={chip.onClick}
            className={cn(
              'inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-semibold',
              'transition-[border-color,background-color,color] duration-[120ms] cursor-pointer',
              chip.active
                ? 'bg-primary-100 border-primary text-primary-800'
                : 'bg-card border-border text-muted-foreground hover:border-primary/50 hover:text-foreground',
            )}
          >
            <span
              className={cn(
                'text-sm font-bold tabular-nums',
                chip.active ? 'text-primary' : 'text-foreground',
              )}
            >
              {chip.count}
            </span>
            {chip.label}
          </button>
        ))}
      </div>

      {/* ── Sticky search + table ─────────────────────────────────────────── */}
      <div className="flex flex-col gap-4">
        {/* Search + actions */}
        <div className="flex flex-col gap-2 min-[900px]:flex-row min-[900px]:items-center min-[900px]:justify-between w-full">
          <div className="flex-1 min-w-0 min-[900px]:min-w-[240px] min-[900px]:max-w-[500px]">
            <Input
              iconLeft={<Icon name="search" size={16} />}
              placeholder="Buscar por nombre, correo, rol…"
              value={query}
              onChange={(e) => setQuery((e.target as HTMLInputElement).value)}
            />
          </div>
          <div className="flex items-center gap-2 flex-wrap flex-shrink-0">
            <Button
              variant="secondary"
              size="md"
              iconLeft={<Icon name="x" size={15} />}
              className="flex-1 sm:flex-none justify-center"
              disabled={!hasFilter}
              onClick={clearAll}
            >
              <span className="hidden sm:inline">Limpiar filtros</span>
            </Button>
            <span className="relative group/tip inline-flex flex-1 sm:flex-none">
              <Button
                variant="primary"
                size="md"
                iconLeft={<Icon name="plus" size={15} />}
                className="w-full justify-center"
                onClick={() => !atUserLimit && guard(() => setModal({ kind: 'new' }))}
                disabled={atUserLimit}
              >
                <span className="hidden sm:inline">Invitar usuario</span>
              </Button>
              {atUserLimit && (
                <span className="pointer-events-none absolute bottom-full right-0 mb-1.5 whitespace-nowrap rounded bg-foreground px-2 py-1 text-2xs leading-tight text-background opacity-0 group-hover/tip:opacity-100 transition-opacity duration-150 z-50">
                  Mejora tu plan para invitar más usuarios
                </span>
              )}
            </span>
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
          {filtered.map((r) => {
            const ua = r.ultimoAcceso ? fmtDateTime(r.ultimoAcceso, now) : null
            return (
              <div
                key={r._uuid}
                className={cn(
                  'bg-card border border-border rounded-lg p-4',
                  !r.activo && 'opacity-60',
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <UserAvatar nombre={r.nombre} rol={r.rol} />
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground text-sm truncate">{r.nombre}</p>
                      <p className="text-xs text-muted-foreground font-mono">
                        {r.id}
                        {r.position ? ` · ${r.position}` : ''}
                      </p>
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
                    Último acceso: {ua.abs} <span className="opacity-60">({ua.rel})</span>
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
              <Button
                variant="ghost"
                size="sm"
                iconLeft={<Icon name="x" size={13} />}
                onClick={clearAll}
              >
                Limpiar
              </Button>
            )}
          </div>
        </div>

        {/* Desktop table */}
        <div className="hidden md:block bg-card border border-border rounded-lg shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead className="sticky top-0 z-[35]">
                <tr>
                  <ThSortable
                    col="id"
                    label="ID"
                    {...thProps}
                    filterKind="text"
                    filterValue={colFilters['id'] ?? null}
                  />
                  <ThSortable
                    col="nombre"
                    label="Nombre completo"
                    {...thProps}
                    filterKind="text"
                    filterValue={colFilters['nombre'] ?? null}
                  />
                  <ThSortable
                    col="position"
                    label="Cargo"
                    {...thProps}
                    filterKind="text"
                    filterValue={colFilters['position'] ?? null}
                  />
                  <ThSortable
                    col="correo"
                    label="Correo"
                    {...thProps}
                    filterKind="text"
                    filterValue={colFilters['correo'] ?? null}
                  />
                  <ThSortable col="telefono" label="Teléfono" {...thProps} filterValue={null} />
                  <ThSortable
                    col="rol"
                    label="Rol"
                    {...thProps}
                    filterKind="multi"
                    filterOpts={noColaborador ? ROLES.filter((r) => r !== 'Colaborador') : ROLES}
                    filterValue={colFilters['rol'] ?? null}
                  />
                  <ThSortable
                    col="activo"
                    label="Estado"
                    {...thProps}
                    filterKind="multi"
                    filterOpts={['Activo', 'Inactivo']}
                    filterValue={colFilters['activo'] ?? null}
                  />
                  <ThSortable
                    col="ingreso"
                    label="Fecha de ingreso"
                    {...thProps}
                    filterKind="daterange"
                    filterValue={colFilters['ingreso'] ?? null}
                    className="hidden lg:table-cell"
                  />
                  <ThSortable
                    col="ultimoAcceso"
                    label="Último acceso"
                    {...thProps}
                    filterKind="daterange"
                    filterValue={colFilters['ultimoAcceso'] ?? null}
                    className="hidden lg:table-cell"
                  />
                  <th className="bg-muted border-b border-border text-right px-4 py-3.5 text-xs font-semibold text-muted-foreground whitespace-nowrap">
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={10}>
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
                {filtered.map((r) => {
                  const ua = r.ultimoAcceso ? fmtDateTime(r.ultimoAcceso, now) : null
                  return (
                    <tr
                      key={r._uuid}
                      className={cn(
                        'border-b border-border last:border-0 transition-colors duration-[120ms] hover:bg-muted/50',
                        !r.activo && 'opacity-60',
                      )}
                    >
                      <td className="px-4 py-3.5 text-xs font-mono text-muted-foreground whitespace-nowrap">
                        {r.id}
                      </td>
                      <td className="px-4 py-3.5 text-sm font-semibold text-foreground whitespace-nowrap">
                        {r.nombre}
                      </td>
                      <td className="px-4 py-3.5 text-sm text-muted-foreground whitespace-nowrap">
                        {r.position || '—'}
                      </td>
                      <td className="px-4 py-3.5 text-sm text-foreground">{r.correo}</td>
                      <td className="px-4 py-3.5 text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                        {r.telefono || '—'}
                      </td>
                      <td className="px-4 py-3.5">
                        <RolePill value={r.rol} />
                      </td>
                      <td className="px-4 py-3.5">
                        <StateDot active={r.activo} />
                      </td>
                      <td className="px-4 py-3.5 text-sm text-muted-foreground tabular-nums hidden lg:table-cell">
                        {fmtDate(r.ingreso)}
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
              <Button
                variant="ghost"
                size="sm"
                iconLeft={<Icon name="x" size={13} />}
                onClick={clearAll}
              >
                Limpiar todos los filtros
              </Button>
            )}
          </div>
        </div>
      </div>
      {/* end sticky section */}

      {/* Modals */}
      {modal &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center md:p-6 bg-primary-900/40"
            onClick={() => modal.kind !== 'creds' && setModal(null)}
          >
            <div
              className="bg-card shadow-xl w-full h-full md:rounded-xl md:max-w-[560px] md:h-auto md:max-h-[calc(100vh-48px)] flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {modal.kind === 'new' && (
                <InviteForm
                  existingIds={data.map((r) => r.id)}
                  noColaborador={noColaborador}
                  tenantCompanyDirection={
                    data.find((u) => u._uuid === getCurrentUserUuid())?.company_direction ?? ''
                  }
                  onCancel={() => setModal(null)}
                  onSave={async (u) => {
                    try {
                      const result = await invite(u)
                      setModal({
                        kind: 'creds',
                        email: result.email,
                        temp_password: result.temp_password,
                      })
                      showToast(`${u.nombre} creado`)
                    } catch (e) {
                      showToast(e instanceof Error ? e.message : String(e), 'error')
                    }
                  }}
                />
              )}
              {modal.kind === 'edit' && (
                <UsuarioForm
                  title={`Editar ${modal.row.nombre}`}
                  sub="Modifica los datos del usuario."
                  initial={modal.row}
                  isSelf={modal.row._uuid === getCurrentUserUuid()}
                  noColaborador={noColaborador}
                  onCancel={() => setModal(null)}
                  now={now}
                  onSave={async (u) => {
                    try {
                      await update(u)
                      setModal(null)
                      showToast(`${u.nombre} actualizado`)
                    } catch (e) {
                      showToast(e instanceof Error ? e.message : String(e), 'error')
                    }
                  }}
                />
              )}
              {modal.kind === 'rol' && (
                <ChangeRoleForm
                  row={modal.row}
                  noColaborador={noColaborador}
                  onCancel={() => setModal(null)}
                  onSave={async (u) => {
                    try {
                      await update(u)
                      setModal(null)
                      showToast(`${u.nombre} ahora es ${u.rol}`)
                    } catch (e) {
                      showToast(e instanceof Error ? e.message : String(e), 'error')
                    }
                  }}
                />
              )}
              {modal.kind === 'creds' && (
                <CredentialsReveal
                  email={modal.email}
                  temp_password={modal.temp_password}
                  onClose={() => setModal(null)}
                />
              )}
              {modal.kind === 'deactivate' && (
                <>
                  <div className="px-6 py-5 border-b border-border shrink-0">
                    <div className="flex items-center gap-3 mb-1">
                      <span className="w-9 h-9 rounded-full bg-warning-100 flex items-center justify-center shrink-0">
                        <Icon name="power" size={18} className="text-warning-700" />
                      </span>
                      <div>
                        <h2 className="text-xl font-bold text-foreground tracking-tight leading-tight">
                          Desactivar usuario
                        </h2>
                        <p className="text-sm text-muted-foreground">{modal.row.nombre}</p>
                      </div>
                    </div>
                  </div>
                  <div className="px-6 py-5 flex-1 space-y-4">
                    <p className="text-sm text-foreground">
                      ¿Seguro que quieres desactivar a <strong>{modal.row.nombre}</strong>?
                    </p>
                    <div className="rounded-lg border border-border bg-muted p-4 space-y-2 text-sm text-muted-foreground">
                      <p className="font-semibold text-foreground text-xs uppercase tracking-wide">
                        ¿Qué significa desactivar un usuario?
                      </p>
                      <ul className="space-y-1.5 list-none">
                        <li className="flex items-start gap-2">
                          <Icon
                            name="x-circle"
                            size={14}
                            className="text-destructive-500 mt-0.5 shrink-0"
                          />
                          No podrá iniciar sesión ni acceder a TerraCore.
                        </li>
                        <li className="flex items-start gap-2">
                          <Icon
                            name="database"
                            size={14}
                            className="text-muted-foreground/70 mt-0.5 shrink-0"
                          />
                          Sus datos e historial se conservan en el sistema.
                        </li>
                        <li className="flex items-start gap-2">
                          <Icon
                            name="rotate-ccw"
                            size={14}
                            className="text-success-600 mt-0.5 shrink-0"
                          />
                          Puedes reactivarlo en cualquier momento.
                        </li>
                      </ul>
                    </div>
                  </div>
                  <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
                    <Button variant="secondary" onClick={() => setModal(null)}>
                      Cancelar
                    </Button>
                    <Button
                      variant="danger"
                      iconLeft={<Icon name="power" size={15} />}
                      onClick={async () => {
                        try {
                          await update({ ...modal.row, activo: false })
                          setModal(null)
                          showToast(`${modal.row.nombre} desactivado`)
                        } catch (e) {
                          showToast(e instanceof Error ? e.message : String(e), 'error')
                        }
                      }}
                    >
                      Desactivar
                    </Button>
                  </div>
                </>
              )}
              {modal.kind === 'delete' && (
                <>
                  <div className="px-6 py-5 border-b border-border shrink-0">
                    <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">
                      Eliminar usuario
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      Esta acción no se puede deshacer.
                    </p>
                  </div>
                  <div className="px-6 py-5 flex-1">
                    <p className="text-sm">
                      ¿Seguro que quieres eliminar a <strong>{modal.row.nombre}</strong> (
                      {modal.row.correo}) del sistema? Perderá acceso inmediatamente.
                    </p>
                  </div>
                  <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
                    <Button variant="secondary" onClick={() => setModal(null)}>
                      Cancelar
                    </Button>
                    <Button
                      variant="danger"
                      iconLeft={<Icon name="trash-2" size={15} />}
                      onClick={async () => {
                        try {
                          await remove(modal.row._uuid)
                          setModal(null)
                          showToast(`${modal.row.nombre} eliminado`)
                        } catch (e) {
                          showToast(e instanceof Error ? e.message : String(e), 'error')
                        }
                      }}
                    >
                      Eliminar
                    </Button>
                  </div>
                </>
              )}
            </div>
          </div>,
          document.body,
        )}

      {blockModal && <TrialBlockModal onClose={() => setBlockModal(false)} />}
      {pastDueModal && <PastDueModal onClose={() => setPastDueModal(false)} />}

      {/* Toast */}
      {toast && (
        <div className="fixed right-6 top-6 z-[200] pointer-events-none">
          <div
            className={cn(
              'flex items-center gap-2.5 px-4 py-3 rounded-md shadow-lg text-sm text-white',
              toast.kind === 'error' ? 'bg-destructive-900' : 'bg-primary-800',
            )}
          >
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
