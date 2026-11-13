import { formatLastAccess, localDay, accessTime, noAccessText } from '@/lib/lastAccess'
import { FormGrid, FormGridWide } from '@/components/molecules/form-grid'
import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import { REQUIRED_MSG, isBlank, isMissing } from '@/lib/requiredFields'
import React, { useState, useMemo, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import { AppLayout } from '@/components/layout/AppLayout'
import { EmptyState } from '@/components/molecules/empty-state'
import { InputGroup } from '@/components/molecules/input-group'
import { ModalFrame } from '@/components/molecules/modal-frame'
import { Notice } from '@/components/molecules/notice'
import { PageHeader } from '@/components/molecules/page-header'
import { SearchField } from '@/components/molecules/search-field'
import { toneChip } from '@/components/molecules/tones'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { UserPhoto } from '@/components/ui/user-photo'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Chip } from '@/components/ui/chip'
import { Icon } from '@/components/ui/icon'
import { IconButton } from '@/components/ui/icon-button'
import { Input } from '@/components/ui/input'
import { PhoneInput } from '@/components/ui/phone-input'
import { DocumentField } from '@/components/shared/document-field'
import { documentError } from '@/lib/document'
import { phoneError } from '@/lib/phone'
import { filteredInput, filterJobTitle, filterPersonName } from '@/lib/textRules'
import { cn } from '@/lib/utils'
import { todayInBogota } from '@/lib/dates'
import type { Usuario } from '@/features/usuarios/types'
import { useUsuarios } from '@/hooks/useUsuarios'
import { useFacilities } from '@/hooks/useFacilities'
import { useFacilityPermissions } from '@/hooks/useFacilityPermissions'
import { FACILITY_TYPE_LABEL } from '@/features/facilities/types'
import { sendResetPassword } from '@/features/usuarios/usuariosService'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { PlanLimitModal } from '@/components/shared/PlanLimitModal'
import { TrialBlockModal } from '@/components/shared/TrialBlockModal'
import { PastDueModal } from '@/components/shared/PastDueModal'
import { useRole } from '@/hooks/useRole'
import { useTenantStatus } from '@/hooks/useTenantStatus'
import { allowsCollaboratorRole, planLimitReached, resolvePlanLimit } from '@/lib/plan'
import { TENANT_STATUS_CHANGED } from '@/lib/operation'

// ── Types ──────────────────────────────────────────────────────────────────
type Rol = 'Administrador' | 'Operario' | 'Colaborador'

interface DateRangeFilter {
  from: string
  to: string
}
type ColFilterVal = string | string[] | DateRangeFilter | null
/** `digits`: a text filter that only takes numbers (the phone). */
type FilterKind = 'text' | 'digits' | 'daterange' | 'multi'

type ModalState =
  | { kind: 'new' }
  | { kind: 'edit'; row: Usuario }
  | { kind: 'rol'; row: Usuario }
  | { kind: 'access'; row: Usuario }
  | { kind: 'delete'; row: Usuario }
  | { kind: 'deactivate'; row: Usuario }
  | {
      kind: 'invited'
      uuid: string
      email: string
      invitationSent: boolean
      detail: string
      queued: boolean
    }

// ── Constants ──────────────────────────────────────────────────────────────
const TODAY = todayInBogota()
const SIN_CARGO = 'Sin cargo'
const ROLES: Rol[] = ['Administrador', 'Operario', 'Colaborador']

// The design's danger action is a solid red button; Button's danger variant is the outlined one.
const DANGER_SOLID = 'border-transparent bg-[#b91c1c] text-white enabled:hover:bg-destructive-900'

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
function fmtDate(iso: string) {
  if (!iso) return '-'
  const [y, m, d] = iso.split('-')
  return y && m && d ? `${d}/${m}/${y}` : '-'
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
const ROLE_TONE: Record<Rol, 'success' | 'warning' | 'neutral'> = {
  Administrador: 'success',
  Operario: 'warning',
  Colaborador: 'neutral',
}

const ROLE_ICON: Record<Rol, string> = {
  Administrador: 'shield-check',
  Operario: 'hard-hat',
  Colaborador: 'book-open',
}

const ROLE_CHIP_TONE: Record<Rol, 'primary' | 'accent' | 'neutral'> = {
  Administrador: 'primary',
  Operario: 'accent',
  Colaborador: 'neutral',
}

const ROLE_CARD_DESCRIPTIONS: Record<Rol, string> = {
  Administrador:
    'Acceso total: usuarios, sedes, finanzas, suscripción y aprobación de exportaciones.',
  Operario: 'Crea y edita animales, insumos, lotes y vacunas. Pide aprobación para exportar CSV.',
  Colaborador: 'Consulta la información sin modificarla. Útil para contadores y asesores.',
}

function RolePill({ value }: { value: Rol }) {
  return (
    <Badge tone={ROLE_TONE[value]} dot={false}>
      {value}
    </Badge>
  )
}

// ── StateBadge ─────────────────────────────────────────────────────────────
function StateBadge({ active }: { active: boolean }) {
  return <Badge tone={active ? 'success' : 'neutral'}>{active ? 'Activo' : 'Inactivo'}</Badge>
}

// ── UserAvatar ─────────────────────────────────────────────────────────────
function UserAvatar({ u, size = 40 }: { u: Usuario; size?: number }) {
  return (
    <UserPhoto
      src={u.avatar}
      name={u.nombre}
      size={size}
      tone={u.rol === 'Administrador' ? 'brand' : 'light'}
    />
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

type RowAction = 'edit' | 'rol' | 'password' | 'access' | 'toggle' | 'delete'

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
  const btnRef = useRef<HTMLSpanElement>(null)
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
    'flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-left text-sm text-foreground transition-colors duration-[120ms] hover:bg-muted max-md:h-12 max-md:text-base'

  if (isSelf) {
    return (
      <IconButton
        variant="ghost"
        title="Editar mi perfil"
        aria-label="Editar mi perfil"
        onClick={() => onAction('edit', row)}
      >
        <Icon name="pencil" size={15} />
      </IconButton>
    )
  }

  if (isOtherAdmin) {
    return (
      <IconButton
        variant="ghost"
        title="Restablecer contraseña"
        aria-label="Restablecer contraseña"
        onClick={() => onAction('password', row)}
      >
        <Icon name="key-round" size={15} />
      </IconButton>
    )
  }

  return (
    <>
      <span ref={btnRef} className="inline-flex">
        <IconButton variant="ghost" title="Acciones" aria-label="Acciones" onClick={handleOpen}>
          <Icon name="ellipsis-vertical" size={16} />
        </IconButton>
      </span>

      {open && (
        <>
          <div aria-hidden="true" className="fixed inset-0 z-[199] bg-primary-900/40 md:hidden" />
          <div
            ref={menuRef}
            className={cn(
              'fixed z-[200] overflow-hidden border border-border bg-white p-1.5 shadow-lg',
              'max-md:inset-x-0 max-md:bottom-0 max-md:rounded-t-3xl max-md:px-3 max-md:pt-2.5 max-md:pb-[30px]',
              'md:top-(--menu-top) md:right-(--menu-right) md:w-[230px] md:rounded-xl',
            )}
            style={
              {
                '--menu-top': `${pos.top}px`,
                '--menu-right': `${pos.right}px`,
              } as React.CSSProperties
            }
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-pill bg-border md:hidden" />
            <div className="mb-2 flex items-center gap-3 px-1 md:hidden">
              <UserAvatar u={row} />
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-base font-bold text-foreground">{row.nombre}</span>
                <span className="truncate text-xs text-muted-foreground">{row.correo}</span>
              </span>
            </div>
            <button className={itemCls} onClick={() => fire('edit')}>
              <Icon name="pencil" size={16} /> Editar usuario
            </button>
            <button className={itemCls} onClick={() => fire('rol')}>
              <Icon name="shield" size={16} /> Cambiar rol
            </button>
            <button className={itemCls} onClick={() => fire('password')}>
              <Icon name="key-round" size={16} /> Restablecer contraseña
            </button>
            <button className={itemCls} onClick={() => fire('access')}>
              <Icon name="map-pin" size={16} /> Accesos por sede
            </button>
            <button className={itemCls} onClick={() => fire('toggle')}>
              <Icon name="power" size={16} /> {row.activo ? 'Desactivar' : 'Activar'}
            </button>
            <div className="my-1 border-t border-muted" />
            <button
              className={cn(itemCls, 'text-destructive-900 hover:bg-destructive-100')}
              onClick={() => fire('delete')}
            >
              <Icon name="trash-2" size={16} /> Eliminar usuario
            </button>
          </div>
        </>
      )}
    </>
  )
}

// ── Field ──────────────────────────────────────────────────────────────────
// For controls that are not a plain Input (DropSelect, DatePickerInput, RolePicker).
const mobileField = 'max-md:h-12 max-md:rounded-xl'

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
      <span className="text-sm font-semibold text-foreground">
        {label}
        {required && (
          <span aria-hidden="true" className="ml-0.5 text-accent">
            *
          </span>
        )}
      </span>
      {children}
    </div>
  )
}

const REQUIRED_NOTE = (
  <p className="mt-3 flex items-center gap-1 text-xs text-muted-foreground">
    <span className="font-medium text-accent">*</span> Los campos marcados con asterisco son
    obligatorios.
  </p>
)

// ── RoleSelect ─────────────────────────────────────────────────────────────
function RoleSelect({
  value,
  roles,
  descriptions,
  onChange,
}: {
  value: Rol
  roles: Rol[]
  descriptions: Record<Rol, string>
  onChange: (r: Rol) => void
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <DropSelect
        ariaLabel="Rol"
        value={value}
        onChange={(v) => onChange(v as Rol)}
        options={roles.map((r) => ({ value: r, label: r }))}
      />
      <span className="text-xs text-muted-foreground">{descriptions[value]}</span>
    </div>
  )
}

/** Photo, name and role of the user a modal is about. */
function UserHeader({ u }: { u: Usuario }) {
  return (
    <div className="mb-5 flex items-center gap-4 rounded-xl border border-border bg-background px-4 py-3.5">
      <UserAvatar u={u} size={64} />
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-base font-semibold text-foreground">{u.nombre}</span>
          <RolePill value={u.rol} />
        </div>
        <span className="truncate text-xs text-muted-foreground">
          {[u.position, u.correo].filter(Boolean).join(' · ') || u.id}
        </span>
      </div>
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
        ingreso: todayInBogota(),
        farm_name: '',
        nit: '',
        documento: '',
        company_direction: '',
        avatar: null,
      },
  )
  const set = (k: keyof UsuarioDraft, v: string | boolean) => setD((p) => ({ ...p, [k]: v }))
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.correo)
  // A phone or document saved before the dial code and the type existed is not rechecked until
  // it is edited, so opening an old profile does not block the other fields.
  // Phone, job title and document are required, but an old user saved without
  // them stays editable until someone fills them (lib/requiredFields.ts).
  const phoneMissing = isMissing(d.telefono, initial?.telefono, !!initial)
  const positionMissing = isMissing(d.position, initial?.position, !!initial)
  const docMissing = isMissing(d.documento, initial?.documento, !!initial)
  const phoneMsg =
    d.telefono !== (initial?.telefono ?? '')
      ? isBlank(d.telefono)
        ? REQUIRED_MSG
        : phoneError(d.telefono)
      : null
  const docChanged =
    d.documento !== (initial?.documento ?? '') ||
    (d.documentoTipo ?? '') !== (initial?.documentoTipo ?? '')
  const docMsg = docChanged
    ? isBlank(d.documento)
      ? REQUIRED_MSG
      : documentError(d.documentoTipo, d.documento)
    : null
  const valid =
    d.id.trim() &&
    d.nombre.trim().length >= 2 &&
    emailOk &&
    d.rol &&
    !phoneMsg &&
    !docMsg &&
    !phoneMissing &&
    !positionMissing &&
    !docMissing
  const isDirty =
    !initial ||
    d.nombre !== initial.nombre ||
    d.correo !== initial.correo ||
    d.telefono !== initial.telefono ||
    d.position !== initial.position ||
    d.rol !== initial.rol ||
    d.activo !== initial.activo ||
    d.documento !== initial.documento ||
    (d.documentoTipo ?? '') !== (initial.documentoTipo ?? '')

  const ua = formatLastAccess(d.ultimoAcceso, now)

  return (
    <ModalFrame
      icon={<Icon name="user-cog" size={20} />}
      title={title}
      subtitle={sub}
      onClose={onCancel}
      footer={
        <>
          <Button variant="secondary" iconLeft={<Icon name="x" size={15} />} onClick={onCancel}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            iconLeft={<Icon name="save" size={15} />}
            disabled={!valid || !isDirty}
            onClick={() => valid && isDirty && onSave({ ...d, rol: d.rol as Rol })}
          >
            Guardar cambios
          </Button>
        </>
      }
    >
      {initial && <UserHeader u={initial} />}
      <FormGrid>
        <InputGroup label="Nombre completo" required>
          <Input
            className={mobileField}
            placeholder="Ej. Carlos Mejía"
            value={d.nombre}
            {...filteredInput(filterPersonName, (v) => set('nombre', v))}
          />
        </InputGroup>
        <InputGroup label="Cargo en la finca" required>
          <Input
            className={mobileField}
            placeholder="Ej. Veterinario, Gerente General"
            value={d.position}
            {...filteredInput(filterJobTitle, (v) => set('position', v))}
          />
        </InputGroup>

        <InputGroup
          label="Correo electrónico"
          required
          error={!emailOk && d.correo.length > 0 ? 'Correo inválido.' : undefined}
        >
          <Input
            className={mobileField}
            type="email"
            placeholder="usuario@terracore.co"
            value={d.correo}
            onChange={(e) => set('correo', e.target.value)}
          />
        </InputGroup>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold text-foreground">
            Teléfono
            <span aria-hidden="true" className="ml-0.5 text-accent">
              *
            </span>
          </span>
          <PhoneInput
            value={d.telefono}
            onChange={(v) => set('telefono', v)}
            invalid={Boolean(phoneMsg)}
            className={cn('h-10', mobileField)}
          />
          {phoneMsg && <p className="text-xs font-medium text-destructive-900">{phoneMsg}</p>}
        </div>

        <FormGridWide>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-foreground">
              Documento de identidad
              <span aria-hidden="true" className="ml-0.5 text-accent">
                *
              </span>
            </span>
            <DocumentField
              sideBySide
              type={d.documentoTipo ?? ''}
              number={d.documento}
              onType={(t) => set('documentoTipo', t)}
              onNumber={(n) => set('documento', n)}
              invalid={Boolean(docMsg)}
              className={cn('h-10', mobileField)}
            />
            {docMsg && <p className="text-xs font-medium text-destructive-900">{docMsg}</p>}
          </div>
        </FormGridWide>

        <Field label="Rol" required>
          {isSelf ? (
            <div className="flex flex-col gap-1.5">
              <Input className={mobileField} value={d.rol} disabled readOnly />
              <span className="text-xs text-muted-foreground">
                No puedes cambiar tu propio rol.
              </span>
            </div>
          ) : (
            <RoleSelect
              value={d.rol as Rol}
              roles={ROLES.filter((r) => !noColaborador || r !== 'Colaborador')}
              descriptions={ROLE_DESCRIPTIONS}
              onChange={(r) => set('rol', r)}
            />
          )}
        </Field>

        <Field label="Estado" required>
          {isSelf ? (
            <Input
              className={mobileField}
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
        <InputGroup label="ID" required>
          <Input className={cn(mobileField, 'font-mono')} value={d.id} disabled readOnly />
        </InputGroup>

        {/* The backend only takes the joining date when the user is created, so
            here it is read-only. */}
        <InputGroup label="Fecha de ingreso">
          <Input
            className={mobileField}
            disabled
            value={d.ingreso ? fmtDate(d.ingreso) : '-'}
            readOnly
          />
        </InputGroup>
        <InputGroup label="Último acceso">
          <Input
            className={mobileField}
            disabled
            value={ua ? `${ua.abs} (${ua.rel})` : noAccessText(d.ultimoAccesoVisible !== false)}
            readOnly
          />
        </InputGroup>
      </FormGrid>
      {REQUIRED_NOTE}
    </ModalFrame>
  )
}

// ── InviteForm ─────────────────────────────────────────────────────────────
function InviteForm({
  existingIds,
  onCancel,
  onSave,
  noColaborador = false,
}: {
  existingIds: string[]
  onCancel: () => void
  /** Rejects with the message to show when the invitation was not created: the form stays open. */
  onSave: (u: Usuario) => void | Promise<void>
  noColaborador?: boolean
}) {
  const autoId = useMemo(() => nextUsrId(existingIds), [existingIds])
  const [busy, setBusy] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [d, setD] = useState({
    nombre: '',
    rol: 'Operario' as Rol,
    correo: '',
    telefono: '',
    position: '',
    ingreso: todayInBogota(),
  })
  const set = <K extends keyof typeof d>(k: K, v: (typeof d)[K]) => setD((p) => ({ ...p, [k]: v }))
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.correo)
  const phoneMsg = isBlank(d.telefono) ? null : phoneError(d.telefono)
  // Every field but the notes is required; the invitation has no notes.
  const valid =
    d.nombre.trim().length >= 2 &&
    emailOk &&
    !phoneMsg &&
    !isBlank(d.telefono) &&
    !isBlank(d.position)

  return (
    <ModalFrame
      icon={<Icon name="user-plus" size={20} />}
      title="Invitar nuevo usuario"
      subtitle="Recibirá un enlace para crear su contraseña."
      onClose={onCancel}
      footer={
        <>
          <Button variant="secondary" iconLeft={<Icon name="x" size={15} />} onClick={onCancel}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            iconLeft={<Icon name="send" size={15} />}
            disabled={!valid || busy}
            onClick={async () => {
              if (!valid || busy) return
              setBusy(true)
              setSubmitError(null)
              try {
                await onSave({
                  _uuid: '',
                  id: autoId,
                  nombre: d.nombre,
                  rol: d.rol,
                  correo: d.correo,
                  telefono: d.telefono,
                  position: d.position,
                  activo: true,
                  ultimoAcceso: '',
                  ingreso: d.ingreso,
                  farm_name: '',
                  nit: '',
                  documento: '',
                  company_direction: '',
                  avatar: null,
                })
              } catch (e) {
                setSubmitError(e instanceof Error ? e.message : String(e))
              } finally {
                setBusy(false)
              }
            }}
          >
            Enviar invitación
          </Button>
        </>
      }
    >
      <FormGrid>
        <InputGroup label="Nombre completo" required>
          <Input
            className={mobileField}
            placeholder="Ej. Carlos Mejía"
            value={d.nombre}
            {...filteredInput(filterPersonName, (v) => set('nombre', v))}
          />
        </InputGroup>
        <InputGroup label="Cargo en la finca" required>
          <Input
            className={mobileField}
            placeholder="Ej. Veterinario, Gerente"
            value={d.position}
            {...filteredInput(filterJobTitle, (v) => set('position', v))}
          />
        </InputGroup>

        <InputGroup
          label="Correo electrónico"
          required
          error={!emailOk && d.correo.length > 0 ? 'Correo inválido.' : undefined}
        >
          <Input
            className={mobileField}
            type="email"
            placeholder="usuario@terracore.co"
            value={d.correo}
            onChange={(e) => set('correo', e.target.value)}
          />
        </InputGroup>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold text-foreground">
            Teléfono
            <span aria-hidden="true" className="ml-0.5 text-accent">
              *
            </span>
          </span>
          <PhoneInput
            value={d.telefono}
            onChange={(v) => set('telefono', v)}
            invalid={Boolean(phoneMsg)}
            className={cn('h-10', mobileField)}
          />
          {phoneMsg && <p className="text-xs font-medium text-destructive-900">{phoneMsg}</p>}
        </div>

        {/* No Estado: the backend always creates the invited user active, it can
            be deactivated later. */}
        <Field label="Fecha de ingreso">
          <DatePickerInput value={d.ingreso} onChange={(v) => set('ingreso', v)} max={TODAY} />
        </Field>

        <Field label="Rol" required>
          <RoleSelect
            value={d.rol}
            roles={ROLES.filter((r) => !noColaborador || r !== 'Colaborador')}
            descriptions={INVITE_ROLE_DESCRIPTIONS}
            onChange={(r) => set('rol', r)}
          />
        </Field>

        <InputGroup label="ID" required>
          <Input className={cn(mobileField, 'font-mono')} value={autoId} disabled readOnly />
        </InputGroup>
        <InputGroup label="Último acceso">
          <Input className={mobileField} disabled value="-" readOnly />
        </InputGroup>
      </FormGrid>
      {submitError && (
        <p role="alert" className="mt-3.5 text-sm font-medium text-destructive-900">
          {submitError}
        </p>
      )}
      {REQUIRED_NOTE}
    </ModalFrame>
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
    <ModalFrame
      icon={<Icon name="shield" size={20} />}
      title={`Cambiar rol de ${row.nombre}`}
      subtitle={
        <>
          Rol actual: <strong>{row.rol}</strong>
        </>
      }
      onClose={onCancel}
      footer={
        <>
          <Button variant="secondary" iconLeft={<Icon name="x" size={15} />} onClick={onCancel}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            iconLeft={<Icon name="shield-check" size={15} />}
            disabled={!changed}
            onClick={() => changed && onSave({ ...row, rol })}
          >
            Asignar nuevo rol
          </Button>
        </>
      }
    >
      <UserHeader u={row} />
      <Field label="Nuevo rol" required>
        <RoleSelect
          value={rol}
          roles={ROLES.filter((r) => !noColaborador || r !== 'Colaborador')}
          descriptions={ROLE_DESCRIPTIONS}
          onChange={setRol}
        />
      </Field>
    </ModalFrame>
  )
}

// ── DatePickerInput ────────────────────────────────────────────────────────
// Same calendar as the date filters of Animales: one look for every date picker.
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
  min,
  ariaLabel,
}: {
  value: string
  onChange: (v: string) => void
  max?: string
  min?: string
  ariaLabel?: string
}) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const parsed = value ? new Date(value + 'T12:00:00') : null
  const today = new Date()
  const maxDate = max ? new Date(max + 'T12:00:00') : null
  const minDate = min ? new Date(min + 'T12:00:00') : null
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
  const isDisabled = (day: number) =>
    (!!maxDate && new Date(viewYear, viewMonth, day) > maxDate) ||
    (!!minDate && new Date(viewYear, viewMonth, day + 1) <= minDate)

  const display = parsed
    ? `${String(parsed.getDate()).padStart(2, '0')}/${String(parsed.getMonth() + 1).padStart(2, '0')}/${parsed.getFullYear()}`
    : ''

  return (
    <div className="relative">
      <button
        type="button"
        ref={triggerRef}
        aria-label={ariaLabel}
        data-dp-trigger=""
        onClick={open ? () => setOpen(false) : openPicker}
        className={cn(
          'w-full h-10 px-3 border border-border rounded-lg text-md bg-white text-left flex items-center gap-2',
          'transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring cursor-pointer',
          open && 'border-primary ring-[3px] ring-ring',
          mobileField,
        )}
      >
        <Icon name="calendar" size={16} className="text-muted-foreground shrink-0" />
        <span className={display ? 'text-foreground' : 'text-placeholder'}>
          {display || 'DD/MM/AAAA'}
        </span>
      </button>
      {open &&
        rect &&
        createPortal(
          <div
            data-dp-drop=""
            style={{
              position: 'fixed',
              top: rect.bottom + 4,
              left: Math.max(8, Math.min(rect.left, window.innerWidth - 288)),
              width: 280,
              zIndex: 10000,
            }}
            className="bg-white border border-border rounded-xl shadow-lg overflow-hidden animate-tc-fade-up"
          >
            <div className="flex items-center justify-between px-3 py-2 border-b border-border">
              <IconButton variant="ghost" size="sm" aria-label="Mes anterior" onClick={prevMonth}>
                <Icon name="chevron-left" size={16} />
              </IconButton>
              <span className="text-sm font-semibold text-foreground select-none">
                {MONTH_NAMES_ES[viewMonth]} {viewYear}
              </span>
              <IconButton variant="ghost" size="sm" aria-label="Mes siguiente" onClick={nextMonth}>
                <Icon name="chevron-right" size={16} />
              </IconButton>
            </div>
            <div className="grid grid-cols-7 px-2 pt-2 pb-0.5">
              {DAY_NAMES_ES.map((d) => (
                <div
                  key={d}
                  className="text-center text-2xs font-semibold text-muted-foreground py-1 select-none"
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
                      'size-8 mx-auto rounded-pill text-sm font-medium flex items-center justify-center transition-colors duration-[100ms] select-none',
                      isSelected(day) && 'bg-primary text-white',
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
  ariaLabel,
  className,
}: {
  value: string
  onChange: (v: string) => void
  options: Array<{ value: string; label: string; hint?: string }>
  ariaLabel?: string
  className?: string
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
    <div className={cn('relative', className)}>
      <button
        type="button"
        ref={triggerRef}
        data-ds-trigger=""
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setRect(triggerRef.current?.getBoundingClientRect() ?? null)
          setOpen((v) => !v)
        }}
        className={cn(
          'h-10 w-full px-3 border border-border rounded-lg text-md bg-white text-left flex items-center justify-between gap-2',
          mobileField,
          'transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring cursor-pointer',
          open && 'border-primary ring-[3px] ring-ring',
        )}
      >
        <span className="truncate text-foreground">{selected?.label ?? '-'}</span>
        <Icon
          name="chevron-down"
          size={14}
          className={cn(
            'text-muted-foreground shrink-0 transition-transform duration-[120ms]',
            open && 'rotate-180',
          )}
        />
      </button>
      {open &&
        rect &&
        createPortal(
          <div
            data-ds-drop=""
            role="listbox"
            aria-label={ariaLabel}
            style={{
              position: 'fixed',
              top: rect.bottom + 4,
              left: Math.max(
                8,
                Math.min(rect.left, window.innerWidth - Math.max(rect.width, 200) - 8),
              ),
              width: Math.max(rect.width, 200),
              zIndex: 10000,
            }}
            className="bg-white border border-border rounded-xl shadow-lg overflow-hidden animate-tc-fade-up p-1"
          >
            {options.map((o) => (
              <button
                key={o.value}
                type="button"
                role="option"
                aria-selected={o.value === value}
                onMouseDown={() => {
                  onChange(o.value)
                  setOpen(false)
                }}
                className={cn(
                  'flex w-full flex-col items-start gap-0.5 text-left px-3 py-2 text-md rounded-lg transition-colors duration-[80ms] cursor-pointer',
                  o.value === value
                    ? 'bg-primary text-primary-foreground font-semibold'
                    : 'text-foreground hover:bg-muted',
                )}
              >
                <span>{o.label}</span>
                {o.hint && (
                  <span
                    className={cn(
                      'text-2xs font-normal',
                      o.value === value ? 'text-white/80' : 'text-muted-foreground',
                    )}
                  >
                    {o.hint}
                  </span>
                )}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </div>
  )
}

// ── FilterPopover ──────────────────────────────────────────────────────────
// Same behaviour as the column filters of Animales: changes apply on "Listo".
function FilterPopover({
  colLabel,
  kind,
  options = [],
  value,
  onChange,
  onClose,
  rect,
}: {
  colLabel: string
  kind: FilterKind
  options?: string[]
  value: ColFilterVal
  onChange: (v: ColFilterVal) => void
  onClose: () => void
  rect: DOMRect | null
}) {
  const emptyVal = (): ColFilterVal =>
    kind === 'multi' ? [] : kind === 'daterange' ? { from: '', to: '' } : ''
  const [pending, setPending] = useState<ColFilterVal>(() => value ?? emptyVal())

  const commit = () => {
    onChange(pending)
    onClose()
  }
  const clear = () => {
    const e = emptyVal()
    setPending(e)
    onChange(e)
    onClose()
  }

  const titleCls = 'tc-eyebrow px-1.5 pt-1 pb-0.5'
  let content: React.ReactNode
  if (kind === 'text' || kind === 'digits') {
    content = (
      <>
        <p className={titleCls}>{kind === 'digits' ? `${colLabel} contiene` : 'Contiene'}</p>
        <Input
          className="h-8 py-1 text-sm"
          autoFocus
          aria-label={`Filtrar ${colLabel}`}
          inputMode={kind === 'digits' ? 'numeric' : undefined}
          placeholder={kind === 'digits' ? 'Solo números' : 'Filtrar…'}
          value={(pending as string) || ''}
          onChange={(e) =>
            setPending(kind === 'digits' ? e.target.value.replace(/\D/g, '') : e.target.value)
          }
          onKeyDown={(e) => e.key === 'Enter' && commit()}
        />
      </>
    )
  } else if (kind === 'daterange') {
    const v = (pending as DateRangeFilter) || { from: '', to: '' }
    content = (
      <>
        <p className={titleCls}>Rango de fechas</p>
        <div className="flex flex-col gap-2">
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground px-0.5">Desde</span>
            <DatePickerInput
              ariaLabel={`${colLabel} desde`}
              value={v.from}
              max={v.to || TODAY}
              onChange={(val) => setPending({ ...v, from: val })}
            />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground px-0.5">Hasta</span>
            <DatePickerInput
              ariaLabel={`${colLabel} hasta`}
              value={v.to}
              min={v.from || undefined}
              max={TODAY}
              onChange={(val) => setPending({ ...v, to: val })}
            />
          </div>
        </div>
      </>
    )
  } else {
    const sel = Array.isArray(pending) ? pending : []
    const toggle = (opt: string) =>
      setPending(sel.includes(opt) ? sel.filter((x) => x !== opt) : [...sel, opt])
    content = (
      <>
        <p className={titleCls}>{colLabel}</p>
        <div className="max-h-52 overflow-y-auto flex flex-col">
          {options.length === 0 && (
            <span className="px-2 py-1.5 text-xs text-muted-foreground">Sin opciones</span>
          )}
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
      </>
    )
  }

  const box = (
    <div className="min-w-[220px] bg-white border border-border rounded-xl shadow-lg p-2.5 flex flex-col gap-1.5 animate-tc-fade-up">
      {content}
      <div className="flex justify-between border-t border-border pt-2 mt-1">
        <Button
          variant="ghost"
          size="sm"
          iconLeft={<Icon name="eraser" size={14} />}
          onClick={clear}
        >
          Limpiar
        </Button>
        <Button
          variant="primary"
          size="sm"
          iconLeft={<Icon name="check" size={14} />}
          onClick={commit}
        >
          Listo
        </Button>
      </div>
    </div>
  )

  if (!rect) return <div className="absolute top-full left-0 z-40 mt-1.5">{box}</div>
  return createPortal(
    <div
      style={{
        position: 'fixed',
        top: rect.bottom + 4,
        left: Math.max(8, Math.min(rect.left, window.innerWidth - 248)),
        zIndex: 9999,
      }}
    >
      {box}
    </div>,
    document.body,
  )
}

// ── FilterButton ───────────────────────────────────────────────────────────
// The cards have no column headers, so every column filter of the old table is a button.
function hasValue(kind: FilterKind, v: ColFilterVal): boolean {
  if (v == null) return false
  if (kind === 'multi') return Array.isArray(v) && v.length > 0
  if (kind === 'daterange') return !!((v as DateRangeFilter).from || (v as DateRangeFilter).to)
  return String(v) !== ''
}

function FilterButton({
  col,
  label,
  kind,
  options,
  value,
  onChange,
  openFilter,
  setOpenFilter,
}: {
  col: string
  label: string
  kind: FilterKind
  options?: string[]
  value: ColFilterVal
  onChange: (col: string, v: ColFilterVal) => void
  openFilter: string | null
  setOpenFilter: (k: string | null) => void
}) {
  const open = openFilter === col
  const btnRef = useRef<HTMLButtonElement>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const active = hasValue(kind, value)
  return (
    <div className="relative shrink-0">
      <button
        type="button"
        ref={btnRef}
        aria-label={`Filtrar ${label}`}
        aria-expanded={open}
        onClick={() => {
          if (!open) setRect(btnRef.current?.getBoundingClientRect() ?? null)
          setOpenFilter(open ? null : col)
        }}
        className={cn(
          'inline-flex h-8 items-center gap-1.5 rounded-pill border px-3 text-xs font-semibold whitespace-nowrap cursor-pointer',
          'transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
          active
            ? 'border-accent-200 bg-accent-100 text-accent-700'
            : 'border-border bg-white text-muted-foreground hover:bg-muted hover:text-foreground',
        )}
      >
        <Icon name="filter" size={13} strokeWidth={1.8} />
        {label}
      </button>
      {open && (
        <FilterPopover
          colLabel={label}
          kind={kind}
          options={options}
          value={value}
          rect={rect}
          onChange={(v) => onChange(col, v)}
          onClose={() => setOpenFilter(null)}
        />
      )}
    </div>
  )
}

const SORT_OPTIONS = [
  { value: '', label: 'Sin orden' },
  { value: 'nombre', label: 'Nombre' },
  { value: 'id', label: 'ID' },
  { value: 'position', label: 'Cargo' },
  { value: 'correo', label: 'Correo' },
  { value: 'telefono', label: 'Teléfono' },
  { value: 'rol', label: 'Rol' },
  { value: 'activo', label: 'Estado' },
  { value: 'ingreso', label: 'Fecha de ingreso' },
  { value: 'ultimoAcceso', label: 'Último acceso' },
]

// ── AccessForm ─────────────────────────────────────────────────────────────
// Facility access and role of one user, without leaving Usuarios.
function AccessForm({
  row,
  noColaborador,
  onCancel,
  onSaveRole,
  onDone,
}: {
  row: Usuario
  noColaborador: boolean
  onCancel: () => void
  onSaveRole: (u: Usuario) => Promise<void>
  onDone: (msg: string, kind?: 'ok' | 'error') => void
}) {
  const { facilities } = useFacilities()
  const { permissions, loading, error, grant, revoke } = useFacilityPermissions()
  const [rol, setRol] = useState<Rol>(row.rol)
  const [selected, setSelected] = useState<Set<string> | null>(null)
  const [busy, setBusy] = useState(false)

  const own = useMemo(() => permissions.filter((p) => p.user === row._uuid), [permissions, row])
  useEffect(() => {
    if (!loading && selected === null) setSelected(new Set(own.map((p) => p.facility)))
  }, [loading, own, selected])

  const isAdminRole = rol === 'Administrador'
  const initialIds = new Set(own.map((p) => p.facility))
  const chosen = selected ?? initialIds
  const toGrant = isAdminRole ? [] : [...chosen].filter((id) => !initialIds.has(id))
  const toRevoke = isAdminRole ? [] : own.filter((p) => !chosen.has(p.facility))
  const roleChanged = rol !== row.rol
  const dirty = roleChanged || toGrant.length > 0 || toRevoke.length > 0

  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev ?? initialIds)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })

  const save = async () => {
    setBusy(true)
    try {
      if (roleChanged) await onSaveRole({ ...row, rol })
      for (const id of toGrant) await grant(row._uuid, id)
      for (const p of toRevoke) await revoke(p.id)
      onDone(`Accesos de ${row.nombre} actualizados`)
    } catch (e) {
      onDone(e instanceof Error ? e.message : String(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ModalFrame
      icon={<Icon name="map-pin" size={20} />}
      title={`Accesos de ${row.nombre}`}
      subtitle="Elige su rol y a qué sedes entra."
      onClose={onCancel}
      footer={
        <>
          <Button variant="secondary" iconLeft={<Icon name="x" size={15} />} onClick={onCancel}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            iconLeft={<Icon name="save" size={15} />}
            disabled={!dirty || busy || loading}
            loading={busy}
            onClick={save}
          >
            Guardar cambios
          </Button>
        </>
      }
    >
      <UserHeader u={row} />
      <div className="flex flex-col gap-5">
        <Field label="Rol" required>
          <RoleSelect
            value={rol}
            roles={ROLES.filter((r) => !noColaborador || r !== 'Colaborador')}
            descriptions={ROLE_DESCRIPTIONS}
            onChange={setRol}
          />
        </Field>
        <div className="flex flex-col gap-2">
          <span className="text-sm font-semibold text-foreground">Sedes</span>
          {isAdminRole ? (
            <Notice tone="info" icon={<Icon name="info" size={14} className="shrink-0" />}>
              Un administrador entra a todas las sedes, también a las nuevas.
            </Notice>
          ) : loading ? (
            <p className="m-0 text-sm text-muted-foreground">Cargando accesos…</p>
          ) : error ? (
            <Notice tone="error" icon={<Icon name="circle-alert" size={14} className="shrink-0" />}>
              {error}
            </Notice>
          ) : facilities.length === 0 ? (
            <p className="m-0 text-sm text-muted-foreground">
              Aún no hay sedes. Créalas en el módulo Sedes.
            </p>
          ) : (
            <ul className="m-0 flex list-none flex-col divide-y divide-muted rounded-xl border border-border p-0">
              {facilities.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-semibold text-foreground">{f.name}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {FACILITY_TYPE_LABEL[f.type]}
                      {f.is_active ? '' : ' · Inactiva'}
                    </span>
                  </span>
                  <Switch
                    checked={chosen.has(f.id)}
                    onCheckedChange={(on) => toggle(f.id, on)}
                    label={<span className="sr-only">Acceso a {f.name}</span>}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </ModalFrame>
  )
}

// ── InvitationSent ──────────────────────────────────────────────────────────
// POST auth/users/ never returns a password: it emails the user a link to
// create one (the same /reset-password flow as a recovery) and says whether
// that email went out.
export function InvitationSent({
  email,
  invitationSent,
  detail,
  queued = false,
  onRetry,
  onClose,
}: {
  email: string
  invitationSent: boolean
  detail: string
  /** The invitation was saved without a connection: the email goes out when it syncs. */
  queued?: boolean
  /** Sends the access link again; only offered when the first email failed. */
  onRetry?: () => Promise<void>
  onClose: () => void
}) {
  const [sent, setSent] = useState(invitationSent)
  const [retrying, setRetrying] = useState(false)
  const [retryError, setRetryError] = useState<string | null>(null)
  const retry = async () => {
    if (!onRetry) return
    setRetrying(true)
    setRetryError(null)
    try {
      await onRetry()
      setSent(true)
    } catch (e) {
      setRetryError(e instanceof Error ? e.message : 'No se pudo enviar el correo.')
    } finally {
      setRetrying(false)
    }
  }
  return (
    <ModalFrame
      icon={
        <Icon name={queued ? 'cloud-upload' : sent ? 'mail-check' : 'triangle-alert'} size={20} />
      }
      iconTone={sent ? (queued ? 'warning' : 'success') : 'warning'}
      title={
        queued
          ? `Invitación guardada para ${email}`
          : sent
            ? `Invitación enviada a ${email}`
            : 'No se pudo enviar la invitación'
      }
      subtitle={sent ? undefined : email}
      mobile="dialog"
      size="sm"
      dismissible={false}
      onClose={onClose}
      footer={
        <Button variant="primary" iconLeft={<Icon name="check" size={15} />} onClick={onClose}>
          Entendido
        </Button>
      }
    >
      <div className="space-y-4">
        <p className="m-0 text-md text-foreground">
          {queued
            ? detail
            : sent
              ? `Enviamos a ${email} un enlace para crear su contraseña.`
              : detail}
        </p>
        {queued ? (
          <Notice tone="info" icon={<Icon name="cloud-upload" size={14} className="shrink-0" />}>
            Aparece como pendiente en la lista hasta que se sincronice.
          </Notice>
        ) : sent ? (
          <Notice tone="info" icon={<Icon name="info" size={14} className="shrink-0" />}>
            El enlace vence en 7 días.
          </Notice>
        ) : (
          <>
            <Notice
              tone="warning"
              icon={<Icon name="triangle-alert" size={14} className="shrink-0" />}
            >
              El usuario quedó creado, pero el correo no salió. Puedes reintentar el envío ahora.
            </Notice>
            {retryError && <p className="m-0 text-sm text-destructive-900">{retryError}</p>}
            {onRetry && (
              <Button variant="secondary" disabled={retrying} onClick={retry}>
                {retrying ? 'Enviando…' : 'Reintentar envío'}
              </Button>
            )}
          </>
        )}
      </div>
    </ModalFrame>
  )
}

// ── UsuariosContent ────────────────────────────────────────────────────────
function UsuariosContent() {
  const { isAdmin } = useRole()
  const { isBlocked, isReadOnly } = useTrialGuard()
  const planStatus = useTenantStatus()
  const noColaborador = !allowsCollaboratorRole(planStatus)
  const [blockModal, setBlockModal] = useState(false)
  // `undefined`: closed. Otherwise the plan to upgrade to, `null` when there is none.
  const [planLimit, setPlanLimit] = useState<{ nextPlan: string | null } | undefined>(undefined)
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
  // `limits.users` of /billing/status/ (cap, use, next plan), the same count the
  // backend rejects on. A status saved before it existed falls back to the plan
  // table and the rows on screen.
  const userCap = resolvePlanLimit(
    planStatus,
    'users',
    data.length,
    !navigator.onLine || data.some((u) => u.pending),
  )
  const userLimit = userCap?.limit ?? null
  const atUserLimit = userCap?.reached === true
  const [query, setQuery] = useState('')
  const [rolFilter, setRolFilter] = useState('all')
  const [estadoFilter, setEstado] = useState('all')
  const [sortKey, setSortKey] = useState<string | null>(null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [colFilters, setColFilters] = useState<Record<string, ColFilterVal>>({})
  const [openFilter, setOpenFilter] = useState<string | null>(null)
  const [modal, setModal] = useState<ModalState | null>(null)
  // `/usuarios?invitar=1` (from the first-login guide) opens the invite form once.
  const [searchParams, setSearchParams] = useSearchParams()
  const wantsInvite = searchParams.get('invitar') === '1'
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
      if (col === 'id' || col === 'nombre' || col === 'correo') {
        const v = String(val).toLowerCase()
        rows = rows.filter((r) =>
          String(r[col as keyof Usuario] ?? '')
            .toLowerCase()
            .includes(v),
        )
      } else if (col === 'telefono') {
        const v = String(val).replace(/\D/g, '')
        if (v) rows = rows.filter((r) => r.telefono.replace(/\D/g, '').includes(v))
      } else if (col === 'position') {
        if (Array.isArray(val)) rows = rows.filter((r) => val.includes(r.position || SIN_CARGO))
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
        // A user with no access has no date to compare, so a range leaves them out.
        if (rf.from)
          rows = rows.filter((r) => !!r.ultimoAcceso && localDay(r.ultimoAcceso) >= rf.from)
        if (rf.to) rows = rows.filter((r) => !!r.ultimoAcceso && localDay(r.ultimoAcceso) <= rf.to)
      }
    })
    if (sortKey) {
      rows = [...rows].sort((a, b) => {
        const sortVal = (u: Usuario) =>
          sortKey === 'activo'
            ? u.activo
              ? 1
              : 0
            : sortKey === 'ultimoAcceso'
              ? accessTime(u.ultimoAcceso)
              : String(u[sortKey as keyof Usuario] ?? '').toLowerCase()
        const av = sortVal(a)
        const bv = sortVal(b)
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

  // The Cargo filter lists the job titles the team actually has, like Ubicación in Animales.
  const positions = useMemo(() => {
    const set = new Set(data.map((r) => r.position || SIN_CARGO))
    return [...set].sort((a, b) =>
      a === SIN_CARGO ? 1 : b === SIN_CARGO ? -1 : a.localeCompare(b, 'es'),
    )
  }, [data])

  const kpis = useMemo(
    () => ({
      total: data.length,
      admin: data.filter((r) => r.rol === 'Administrador').length,
      oper: data.filter((r) => r.rol === 'Operario').length,
      lect: data.filter((r) => r.rol === 'Colaborador').length,
    }),
    [data],
  )

  useEffect(() => {
    if (!wantsInvite || loading) return
    setSearchParams({}, { replace: true })
    if (!isAdmin) return
    guard(() =>
      atUserLimit
        ? setPlanLimit({ nextPlan: userCap?.next_plan ?? null })
        : setModal({ kind: 'new' }),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsInvite, loading, isAdmin])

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
    if (kind === 'access') return guard(() => setModal({ kind: 'access', row }))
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

  const filterProps = { onChange: setColFilter, openFilter, setOpenFilter }

  const roleCards = ROLES.filter((r) => !noColaborador || r !== 'Colaborador')
  const roleCount: Record<Rol, number> = {
    Administrador: kpis.admin,
    Operario: kpis.oper,
    Colaborador: kpis.lect,
  }
  const planName = planStatus?.plan
    ? planStatus.plan.charAt(0).toUpperCase() + planStatus.plan.slice(1)
    : ''
  const currentUuid = getCurrentUserUuid()

  const filterChips = [
    {
      label: 'Todos',
      count: kpis.total,
      active: rolFilter === 'all' && estadoFilter === 'all',
      onClick: () => {
        setRolFilter('all')
        setEstado('all')
      },
    },
    ...roleCards.map((r) => ({
      label: r,
      count: roleCount[r],
      active: rolFilter === r,
      onClick: () => setRolFilter(rolFilter === r ? 'all' : r),
    })),
  ]

  return (
    <div className="p-4 md:p-6 lg:p-8 space-y-4 md:space-y-6">
      {/* Filter popover backdrop */}
      {openFilter && <div className="fixed inset-0 z-30" onClick={() => setOpenFilter(null)} />}

      <PageHeader
        title="Usuarios"
        subtitle="Gestiona el equipo que accede a TerraCore y su rol."
        className="max-md:flex-col max-md:items-stretch"
        actions={
          <>
            {userLimit !== null && (
              <span className="flex items-center gap-1.5 self-center text-xs text-muted-foreground max-md:w-full max-md:rounded-xl max-md:border max-md:border-border max-md:bg-white max-md:px-3.5 max-md:py-3">
                <Icon name="users" size={14} />
                {userCap?.used ?? data.length} de {userLimit} usuarios del plan {planName}
              </span>
            )}
            <Button
              variant="secondary"
              size="md"
              iconLeft={<Icon name="user" size={15} />}
              onClick={() => window.dispatchEvent(new CustomEvent('tc:open-profile'))}
            >
              Mi perfil
            </Button>
            <span className="group/tip relative inline-flex max-md:contents">
              <Button
                variant="primary"
                size="md"
                iconLeft={<Icon name="user-plus" size={15} className="max-md:size-5" />}
                className="max-md:fixed max-md:right-4 max-md:bottom-[102px] max-md:z-30 max-md:h-13 max-md:rounded-[16px] max-md:px-5 max-md:text-base max-md:shadow-fab"
                onClick={() =>
                  guard(() =>
                    atUserLimit
                      ? setPlanLimit({ nextPlan: userCap?.next_plan ?? null })
                      : setModal({ kind: 'new' }),
                  )
                }
              >
                <span className="md:hidden">Invitar</span>
                <span className="max-md:hidden">Invitar usuario</span>
              </Button>
            </span>
          </>
        }
      />

      {/* Role cards */}
      <div
        className={cn(
          'hidden gap-4 md:grid',
          roleCards.length === 3 ? 'md:grid-cols-3' : 'md:grid-cols-2',
        )}
      >
        {roleCards.map((r) => (
          <div
            key={r}
            className="flex items-start gap-3.5 rounded-xl border border-border bg-white px-[18px] py-4"
          >
            <span
              className={cn(
                'flex size-10 shrink-0 items-center justify-center rounded-[11px]',
                toneChip[ROLE_CHIP_TONE[r]],
              )}
            >
              <Icon name={ROLE_ICON[r]} size={20} />
            </span>
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex items-baseline gap-2">
                <h3 className="m-0 text-md font-semibold text-foreground">{r}</h3>
                <span className="text-xs font-medium text-muted-foreground">
                  {roleCount[r]} {roleCount[r] === 1 ? 'usuario' : 'usuarios'}
                </span>
              </div>
              <p className="m-0 text-xs leading-normal text-muted-foreground">
                {ROLE_CARD_DESCRIPTIONS[r]}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* ── Chips, search, filters and sort ───────────────────────────────── */}
      <div className="flex flex-col gap-3 md:rounded-xl md:border md:border-border md:bg-white md:px-4 md:py-3.5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex gap-2 overflow-x-auto max-md:-mx-4 max-md:px-4 max-md:pb-0.5">
            {filterChips.map((chip) => (
              <Chip
                key={chip.label}
                active={chip.active}
                count={chip.count}
                onClick={chip.onClick}
                className="max-md:h-9"
              >
                {chip.label}
              </Chip>
            ))}
          </div>
          <SearchField
            className="w-full max-md:h-12 max-md:rounded-xl md:w-[280px]"
            placeholder="Buscar por nombre, correo, rol…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between md:border-t md:border-border md:pt-3">
          <div className="flex gap-2 overflow-x-auto max-md:-mx-4 max-md:px-4 max-md:pb-0.5 md:flex-wrap">
            <FilterButton
              col="id"
              label="ID"
              kind="text"
              value={colFilters['id'] ?? null}
              {...filterProps}
            />
            <FilterButton
              col="nombre"
              label="Nombre"
              kind="text"
              value={colFilters['nombre'] ?? null}
              {...filterProps}
            />
            <FilterButton
              col="position"
              label="Cargo"
              kind="multi"
              options={positions}
              value={colFilters['position'] ?? null}
              {...filterProps}
            />
            <FilterButton
              col="correo"
              label="Correo"
              kind="text"
              value={colFilters['correo'] ?? null}
              {...filterProps}
            />
            <FilterButton
              col="telefono"
              label="Teléfono"
              kind="digits"
              value={colFilters['telefono'] ?? null}
              {...filterProps}
            />
            <FilterButton
              col="rol"
              label="Rol"
              kind="multi"
              options={noColaborador ? ROLES.filter((r) => r !== 'Colaborador') : ROLES}
              value={colFilters['rol'] ?? null}
              {...filterProps}
            />
            <FilterButton
              col="activo"
              label="Estado"
              kind="multi"
              options={['Activo', 'Inactivo']}
              value={colFilters['activo'] ?? null}
              {...filterProps}
            />
            <FilterButton
              col="ingreso"
              label="Fecha de ingreso"
              kind="daterange"
              value={colFilters['ingreso'] ?? null}
              {...filterProps}
            />
            <FilterButton
              col="ultimoAcceso"
              label="Último acceso"
              kind="daterange"
              value={colFilters['ultimoAcceso'] ?? null}
              {...filterProps}
            />
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="text-xs font-semibold text-muted-foreground">Ordenar</span>
            <DropSelect
              ariaLabel="Ordenar por"
              className="w-[170px] [&>button]:h-8 [&>button]:text-sm"
              value={sortKey ?? ''}
              onChange={(v) => {
                setSortKey(v || null)
                setSortDir('asc')
              }}
              options={SORT_OPTIONS}
            />
            <IconButton
              variant="ghost"
              disabled={!sortKey}
              aria-label={sortDir === 'asc' ? 'Orden ascendente' : 'Orden descendente'}
              title={sortDir === 'asc' ? 'Ascendente' : 'Descendente'}
              onClick={() => sortKey && onSort(sortKey)}
            >
              <Icon
                name={sortDir === 'asc' ? 'arrow-up-narrow-wide' : 'arrow-down-wide-narrow'}
                size={16}
              />
            </IconButton>
          </div>
        </div>
      </div>

      {/* ── User cards ────────────────────────────────────────────────────── */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-border bg-white">
          <EmptyState icon={<Icon name="search" size={22} />} className="py-12">
            <p className="m-0 text-base font-semibold">Sin resultados</p>
            <p className="m-0 text-center">
              No hay usuarios que coincidan con los filtros actuales.
            </p>
            {hasFilter && (
              <Button
                variant="secondary"
                size="sm"
                iconLeft={<Icon name="x" size={14} />}
                onClick={clearAll}
              >
                Limpiar filtros
              </Button>
            )}
          </EmptyState>
        </div>
      ) : (
        <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 md:gap-4 xl:grid-cols-3 2xl:grid-cols-4">
          {filtered.map((r) => {
            const ua = formatLastAccess(r.ultimoAcceso, now)
            return (
              <li
                key={r._uuid}
                className={cn(
                  'flex flex-col rounded-xl border border-border bg-white p-4 transition-shadow duration-[120ms] hover:shadow-md',
                  !r.activo && 'opacity-60',
                )}
              >
                <div className="flex items-start gap-3.5">
                  <UserAvatar u={r} size={64} />
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-col">
                        <p className="m-0 flex items-center gap-1.5 text-base leading-tight font-semibold text-foreground">
                          <span className="truncate">{r.nombre}</span>
                          <DirtyIndicator isDirty={r.pending} />
                          {r._uuid === currentUuid && (
                            <span className="shrink-0 rounded-sm bg-muted px-1.5 py-px text-2xs font-semibold text-muted-foreground">
                              Tú
                            </span>
                          )}
                        </p>
                        <p
                          className={cn(
                            'm-0 mt-0.5 flex items-center gap-1.5 truncate text-sm font-semibold',
                            r.position ? 'text-primary' : 'text-muted-foreground italic',
                          )}
                        >
                          <Icon name="briefcase" size={14} className="shrink-0" />
                          <span className="truncate">{r.position || SIN_CARGO}</span>
                        </p>
                      </div>
                      {isAdmin && (
                        <div className="-mt-1 -mr-1.5 shrink-0">
                          <RowMenu row={r} onAction={handleRowAction} />
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <RolePill value={r.rol} />
                      <StateBadge active={r.activo} />
                    </div>
                  </div>
                </div>
                <dl className="m-0 mt-4 grid gap-2 border-t border-muted pt-3 text-xs">
                  {(r.correo || r.telefono) && (
                    <div className="grid grid-cols-2 gap-2">
                      <div className="flex min-w-0 items-center gap-2 text-foreground">
                        <dt className="sr-only">Correo</dt>
                        <Icon name="mail" size={14} className="shrink-0 text-muted-foreground" />
                        <dd className="m-0 truncate" title={r.correo}>
                          {r.correo || '-'}
                        </dd>
                      </div>
                      <div className="flex min-w-0 items-center gap-2 text-foreground">
                        <dt className="sr-only">Teléfono</dt>
                        <Icon name="phone" size={14} className="shrink-0 text-muted-foreground" />
                        <dd className="m-0 truncate tabular-nums">{r.telefono || '-'}</dd>
                      </div>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 text-muted-foreground">
                    <dt>ID</dt>
                    <dd className="m-0 font-mono">{r.id}</dd>
                  </div>
                  {r.ingreso && (
                    <div className="flex items-center justify-between gap-2 text-muted-foreground">
                      <dt>Ingreso</dt>
                      <dd className="m-0 tabular-nums">{fmtDate(r.ingreso)}</dd>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 text-muted-foreground">
                    <dt>Último acceso</dt>
                    <dd className="m-0 text-right tabular-nums">
                      {ua ? (
                        <>
                          {ua.abs} <span className="opacity-70">({ua.rel})</span>
                        </>
                      ) : (
                        noAccessText(r.ultimoAccesoVisible !== false)
                      )}
                    </dd>
                  </div>
                </dl>
              </li>
            )
          })}
        </ul>
      )}
      <div className="flex items-center justify-between px-1 text-sm text-muted-foreground">
        <span>
          {filtered.length === data.length
            ? `${data.length} usuarios en total`
            : `Mostrando ${filtered.length} de ${data.length} usuarios`}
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

      {/* Modals */}
      {modal?.kind === 'new' && (
        <InviteForm
          existingIds={data.map((r) => r.id)}
          noColaborador={noColaborador}
          onCancel={() => setModal(null)}
          onSave={async (u) => {
            try {
              const result = await invite(u)
              setModal({
                kind: 'invited',
                uuid: result.user._uuid,
                email: result.email,
                invitationSent: result.invitationSent,
                detail: result.detail,
                queued: result.queued,
              })
              showToast(result.queued ? `${u.nombre}: invitación guardada` : `${u.nombre} creado`)
            } catch (e) {
              // 400 `plan_limit_reached`: the cap was hit between the status
              // and the click (another admin invited first). Same modal as the
              // button, with the `next_plan` the backend sent.
              const limit = planLimitReached(e)
              if (limit) {
                setModal(null)
                setPlanLimit({ nextPlan: limit.nextPlan })
                window.dispatchEvent(new Event(TENANT_STATUS_CHANGED))
                return
              }
              // Anything else (the invitation email could not be sent and the
              // backend created nobody, a 5xx): the form stays open with the
              // message so the user can retry. The form shows what we throw.
              throw e
            }
          }}
        />
      )}
      {modal?.kind === 'edit' && (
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
      {modal?.kind === 'rol' && (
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
      {modal?.kind === 'access' && (
        <AccessForm
          row={modal.row}
          noColaborador={noColaborador}
          onCancel={() => setModal(null)}
          onSaveRole={update}
          onDone={(msg, kind) => {
            if (kind !== 'error') setModal(null)
            showToast(msg, kind)
          }}
        />
      )}
      {modal?.kind === 'invited' && (
        <InvitationSent
          email={modal.email}
          invitationSent={modal.invitationSent}
          detail={modal.detail}
          queued={modal.queued}
          onRetry={() => sendResetPassword(modal.uuid)}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.kind === 'deactivate' && (
        <ModalFrame
          icon={<Icon name="power" size={20} />}
          iconTone="danger"
          title="Desactivar usuario"
          mobile="dialog"
          size="sm"
          onClose={() => setModal(null)}
          footer={
            <>
              <Button
                variant="secondary"
                iconLeft={<Icon name="x" size={15} />}
                onClick={() => setModal(null)}
              >
                Cancelar
              </Button>
              <Button
                variant="danger"
                className={DANGER_SOLID}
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
            </>
          }
        >
          <div className="space-y-3.5">
            <UserHeader u={modal.row} />
            <p className="m-0 text-md leading-normal text-foreground">
              ¿Seguro que quieres desactivar a <strong>{modal.row.nombre}</strong>?
            </p>
            <div className="space-y-3 rounded-xl bg-background px-4 py-3.5 text-sm text-muted-foreground">
              <p className="m-0 font-semibold text-foreground">
                ¿Qué significa desactivar un usuario?
              </p>
              <ul className="m-0 list-none space-y-2.5 p-0">
                <li className="flex items-start gap-2">
                  <Icon name="x-circle" size={14} className="mt-0.5 shrink-0 text-destructive" />
                  No podrá iniciar sesión ni acceder a TerraCore.
                </li>
                <li className="flex items-start gap-2">
                  <Icon name="database" size={14} className="mt-0.5 shrink-0" />
                  Sus datos e historial se conservan en el sistema.
                </li>
                <li className="flex items-start gap-2">
                  <Icon name="rotate-ccw" size={14} className="mt-0.5 shrink-0 text-success" />
                  Puedes reactivarlo en cualquier momento.
                </li>
              </ul>
            </div>
          </div>
        </ModalFrame>
      )}
      {modal?.kind === 'delete' && (
        <ModalFrame
          icon={<Icon name="trash-2" size={20} />}
          iconTone="danger"
          title="Eliminar usuario"
          subtitle="Esta acción no se puede deshacer."
          mobile="dialog"
          size="sm"
          onClose={() => setModal(null)}
          footer={
            <>
              <Button
                variant="secondary"
                iconLeft={<Icon name="x" size={15} />}
                onClick={() => setModal(null)}
              >
                Cancelar
              </Button>
              <Button
                variant="danger"
                className={DANGER_SOLID}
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
            </>
          }
        >
          <UserHeader u={modal.row} />
          <div className="space-y-3.5">
            <p className="m-0 text-md leading-normal text-foreground">
              ¿Seguro que quieres eliminar a <strong>{modal.row.nombre}</strong> ({modal.row.correo}
              ) del sistema? Perderá acceso inmediatamente.
            </p>
            <div className="space-y-3 rounded-xl bg-background px-4 py-3.5 text-sm text-muted-foreground">
              <p className="m-0 font-semibold text-foreground">Qué se elimina y qué se conserva</p>
              <ul className="m-0 list-none space-y-2.5 p-0">
                <li className="flex items-start gap-2">
                  <Icon name="trash-2" size={14} className="mt-0.5 shrink-0 text-destructive" />
                  Se eliminan su cuenta y sus relaciones con los módulos: accesos a sedes,
                  notificaciones y solicitudes de exportación.
                </li>
                <li className="flex items-start gap-2">
                  <Icon name="unlink" size={14} className="mt-0.5 shrink-0" />
                  Los registros donde figura (vacunas, lotes, compras, pérdidas y movimientos de
                  insumos) se conservan, pero quedan sin responsable.
                </li>
                <li className="flex items-start gap-2">
                  <Icon name="power" size={14} className="mt-0.5 shrink-0 text-success" />
                  Si solo quieres quitarle el acceso, desactívalo: así no pierdes nada.
                </li>
              </ul>
            </div>
          </div>
        </ModalFrame>
      )}

      {planLimit && planStatus && (
        <PlanLimitModal
          kind="users"
          plan={planStatus.plan}
          nextPlan={planLimit.nextPlan}
          onClose={() => setPlanLimit(undefined)}
        />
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
