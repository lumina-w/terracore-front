import { formatLastAccess, localDay, accessTime, noAccessText } from '@/lib/lastAccess'
import { RowActions } from '@/components/shared/DataTable'
import { DeleteConfirmModal } from '@/components/molecules/delete-confirm-modal'
import { FilterButton, type ColFilterVal, type RangeFilter } from '@/components/shared/SortableTh'
import { PageSkeleton, ListSkeleton } from '@/components/ui/skeleton'
import { FormGrid, FormGridWide } from '@/components/molecules/form-grid'
import { NotesInput } from '@/components/molecules/form-modal'
import {
  controlledFieldIsFilled,
  useReportRequiredField,
  withInvalidControl,
} from '@/components/molecules/form-validity'
import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import { isBlank, isMissing } from '@/lib/requiredFields'
import React, { useState, useMemo, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTour } from '@/hooks/useTour'
import {
  clearPrerequisiteTour,
  getPrerequisiteTour,
  startPrerequisiteTour,
} from '@/lib/prerequisiteTour'
import { AppLayout } from '@/components/layout/AppLayout'
import { EmptyState } from '@/components/molecules/empty-state'
import { InputGroup } from '@/components/molecules/input-group'
import { ModalFrame } from '@/components/molecules/modal-frame'
import { Notice } from '@/components/molecules/notice'
import { PageHeader } from '@/components/molecules/page-header'
import { ClearFiltersButton } from '@/components/molecules/module-actions'
import { SearchField } from '@/components/molecules/search-field'
import { SummaryCards } from '@/components/molecules/summary-cards'
import { categoryLook, KpiCard, KpiDistribution, KpiEmpty } from '@/components/molecules/kpi-card'
import { ListRow } from '@/components/molecules/list-row'
import { SectionCard } from '@/components/molecules/section-card'
import { ChartTooltip } from '@/components/molecules/chart-tooltip'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { UserPhoto } from '@/components/ui/user-photo'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CancelButton, SaveButton } from '@/components/ui/action-buttons'
import { Chip, ChipGroup } from '@/components/ui/chip'
import { Icon } from '@/components/ui/icon'
import { IconButton } from '@/components/ui/icon-button'
import { Input } from '@/components/ui/input'
import { PhoneInput } from '@/components/ui/phone-input'
import { DocumentField } from '@/components/shared/document-field'
import { documentError, type DocumentType } from '@/lib/document'
import { phoneError } from '@/lib/phone'
import { filteredInput, filterJobTitle, filterPersonName } from '@/lib/textRules'
import { cn } from '@/lib/utils'
import { todayInBogota } from '@/lib/dates'
import type { Usuario } from '@/features/usuarios/types'
import { useUsuarios } from '@/hooks/useUsuarios'
import { useFacilities } from '@/hooks/useFacilities'
import { useFacilityPermissions } from '@/hooks/useFacilityPermissions'
import { useActiveFacility } from '@/context/facility-context'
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
import { useToast } from '@/hooks/useToast'
import { useModalHistory } from '@/hooks/useModalHistory'
import { CustomSelect } from '@/components/shared/form-fields'

// ── Types ──────────────────────────────────────────────────────────────────
type Rol = 'Administrador' | 'Operario' | 'Colaborador'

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

const ROLE_CARD_DESCRIPTIONS: Record<Rol, string> = {
  Administrador:
    'Acceso total: usuarios, sedes, finanzas, suscripción y aprobación de exportaciones.',
  Operario:
    'Crea y edita animales, cultivos, insumos, herramientas, lotes y salud animal. Pide aprobación para exportar CSV.',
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

  if (isSelf) {
    return (
      <RowActions
        edit={{
          label: 'Editar mi perfil',
          title: 'Editar mi perfil',
          onClick: () => onAction('edit', row),
        }}
      />
    )
  }

  if (isOtherAdmin) {
    return (
      <RowActions
        extra={[
          {
            key: 'password',
            icon: 'key-round',
            label: 'Restablecer contraseña',
            title: 'Restablecer contraseña',
            onClick: () => onAction('password', row),
          },
        ]}
      />
    )
  }

  return (
    <RowActions
      extra={[
        {
          key: 'rol',
          icon: 'shield',
          variant: 'primary',
          label: 'Cambiar rol',
          onClick: () => onAction('rol', row),
        },
        {
          key: 'access',
          icon: 'map-pin',
          variant: 'secondary',
          label: 'Accesos por sede',
          onClick: () => onAction('access', row),
        },
        {
          key: 'password',
          icon: 'key-round',
          variant: 'tertiary',
          label: 'Restablecer contraseña',
          onClick: () => onAction('password', row),
        },
        {
          key: 'toggle',
          icon: 'power',
          variant: 'tertiary',
          label: row.activo ? 'Desactivar' : 'Activar',
          onClick: () => onAction('toggle', row),
        },
      ]}
      edit={{
        label: 'Editar usuario',
        title: 'Editar usuario',
        onClick: () => onAction('edit', row),
      }}
      remove={{
        label: 'Eliminar usuario',
        title: 'Eliminar usuario',
        onClick: () => onAction('delete', row),
      }}
      menuHeader={
        <div className="mb-2 flex items-center gap-3 px-1">
          <UserAvatar u={row} />
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-base font-bold text-foreground">{row.nombre}</span>
            <span className="truncate text-xs text-muted-foreground">{row.correo}</span>
          </span>
        </div>
      }
    />
  )
}

// ── Field ──────────────────────────────────────────────────────────────────
// For controls that are not a plain Input (CustomSelect, DatePickerInput, RolePicker).
const mobileField = 'max-md:h-12 max-md:rounded-xl'

function Field({
  label,
  children,
  required = false,
  optional = false,
}: {
  label: string
  children: React.ReactNode
  required?: boolean
  optional?: boolean
}) {
  const fieldId = React.useId()
  const filled = controlledFieldIsFilled(children)
  useReportRequiredField(fieldId, required, filled)
  const missingRequired = required && filled === false
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold text-foreground">
        {label}
        {required && (
          <span aria-hidden="true" className="ml-0.5 text-accent">
            *
          </span>
        )}
        {optional && <span className="ml-1 font-normal text-muted-foreground">(opcional)</span>}
      </span>
      {withInvalidControl(children, missingRequired)}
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
      <CustomSelect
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
  const { isAdmin } = useRole()
  const canEditEstado = isAdmin && !isSelf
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
        notas: '',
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
  const phoneChanged = d.telefono !== (initial?.telefono ?? '')
  const phoneMsg = phoneChanged && !isBlank(d.telefono) ? phoneError(d.telefono) : null
  const phoneInvalid = Boolean(phoneMsg) || isBlank(d.telefono)
  const docChanged =
    d.documento !== (initial?.documento ?? '') ||
    (d.documentoTipo ?? '') !== (initial?.documentoTipo ?? '')
  const docMsg =
    docChanged && !isBlank(d.documento) ? documentError(d.documentoTipo, d.documento) : null
  const docInvalid = Boolean(docMsg) || !d.documentoTipo || isBlank(d.documento)
  const valid =
    d.id.trim() &&
    d.nombre.trim().length >= 2 &&
    emailOk &&
    d.rol &&
    !phoneMsg &&
    !(phoneChanged && isBlank(d.telefono)) &&
    !docMsg &&
    !(docChanged && isBlank(d.documento)) &&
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
    (d.documentoTipo ?? '') !== (initial.documentoTipo ?? '') ||
    (d.notas ?? '') !== (initial.notas ?? '')

  const ua = formatLastAccess(d.ultimoAcceso, now)

  return (
    <ModalFrame
      icon={<Icon name="user-cog" size={20} />}
      title={title}
      subtitle={sub}
      onClose={onCancel}
      footer={
        <>
          <CancelButton onClick={onCancel} />
          <SaveButton
            disabled={!valid || !isDirty}
            onClick={() => valid && isDirty && onSave({ ...d, rol: d.rol as Rol })}
          />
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
            invalid={phoneInvalid}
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
              invalid={docInvalid}
              className={cn('h-10', mobileField)}
            />
            {docMsg && <p className="text-xs font-medium text-destructive-900">{docMsg}</p>}
          </div>
        </FormGridWide>

        <Field label="Rol" required>
          {isSelf || !isAdmin ? (
            <div className="flex flex-col gap-1.5">
              <Input className={mobileField} value={d.rol} disabled readOnly />
              {isSelf && (
                <span className="text-xs text-muted-foreground">
                  No puedes cambiar tu propio rol.
                </span>
              )}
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
          {canEditEstado ? (
            <CustomSelect
              ariaLabel="Estado"
              value={d.activo ? '1' : '0'}
              onChange={(v) => set('activo', v === '1')}
              options={[
                { value: '1', label: 'Activo' },
                { value: '0', label: 'Inactivo' },
              ]}
            />
          ) : (
            <Input
              className={mobileField}
              value={d.activo ? 'Activo' : 'Inactivo'}
              disabled
              readOnly
            />
          )}
        </Field>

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

        <InputGroup label="ID" required>
          <Input className={cn(mobileField, 'font-mono')} value={d.id} disabled readOnly />
        </InputGroup>
        <Field label="Notas" optional>
          <NotesInput
            maxLength={500}
            placeholder="Notas internas del usuario…"
            value={d.notas ?? ''}
            onChange={(e) => set('notas', e.target.value)}
          />
        </Field>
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
  const { isAdmin } = useRole()
  const autoId = useMemo(() => nextUsrId(existingIds), [existingIds])
  const ingreso = useMemo(() => todayInBogota(), [])
  const [busy, setBusy] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [d, setD] = useState({
    nombre: '',
    rol: 'Operario' as Rol,
    activo: true,
    correo: '',
    telefono: '',
    position: '',
    documentoTipo: '' as DocumentType | '',
    documento: '',
    notas: '',
  })
  const set = <K extends keyof typeof d>(k: K, v: (typeof d)[K]) => setD((p) => ({ ...p, [k]: v }))
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.correo)
  const phoneMsg = isBlank(d.telefono) ? null : phoneError(d.telefono)
  const phoneInvalid = Boolean(phoneMsg) || isBlank(d.telefono)
  const docMsg = isBlank(d.documento) ? null : documentError(d.documentoTipo, d.documento, true)
  const docInvalid = Boolean(docMsg) || !d.documentoTipo || isBlank(d.documento)
  const valid =
    d.nombre.trim().length >= 2 &&
    emailOk &&
    !phoneMsg &&
    !isBlank(d.telefono) &&
    !isBlank(d.position) &&
    !documentError(d.documentoTipo, d.documento, true)

  return (
    <ModalFrame
      icon={<Icon name="user-plus" size={20} />}
      title="Invitar nuevo usuario"
      subtitle="Recibirá un enlace para crear su contraseña."
      onClose={onCancel}
      footer={
        <>
          <CancelButton onClick={onCancel} />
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
                  activo: d.activo,
                  ultimoAcceso: '',
                  ingreso,
                  farm_name: '',
                  nit: '',
                  documento: d.documento,
                  documentoTipo: d.documentoTipo,
                  notas: d.notas,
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
            data-tour="invite-position-input"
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
            invalid={phoneInvalid}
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
              type={d.documentoTipo}
              number={d.documento}
              onType={(t) => set('documentoTipo', t)}
              onNumber={(n) => set('documento', n)}
              invalid={docInvalid}
              className={cn('h-10', mobileField)}
            />
            {docMsg && <p className="text-xs font-medium text-destructive-900">{docMsg}</p>}
          </div>
        </FormGridWide>

        <Field label="Rol" required>
          <RoleSelect
            value={d.rol}
            roles={ROLES.filter((r) => !noColaborador || r !== 'Colaborador')}
            descriptions={INVITE_ROLE_DESCRIPTIONS}
            onChange={(r) => set('rol', r)}
          />
        </Field>
        <Field label="Estado" required>
          {isAdmin ? (
            <CustomSelect
              ariaLabel="Estado"
              value={d.activo ? '1' : '0'}
              onChange={(v) => set('activo', v === '1')}
              options={[
                { value: '1', label: 'Activo' },
                { value: '0', label: 'Inactivo' },
              ]}
            />
          ) : (
            <Input
              className={mobileField}
              value={d.activo ? 'Activo' : 'Inactivo'}
              disabled
              readOnly
            />
          )}
        </Field>

        <InputGroup label="Fecha de ingreso">
          <Input className={mobileField} value={fmtDate(ingreso)} disabled readOnly />
        </InputGroup>
        <InputGroup label="Último acceso">
          <Input className={mobileField} disabled value="-" readOnly />
        </InputGroup>

        <InputGroup label="ID" required>
          <Input className={cn(mobileField, 'font-mono')} value={autoId} disabled readOnly />
        </InputGroup>
        <Field label="Notas" optional>
          <NotesInput
            maxLength={500}
            placeholder="Notas internas del usuario…"
            value={d.notas}
            onChange={(e) => set('notas', e.target.value)}
          />
        </Field>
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
          <CancelButton onClick={onCancel} />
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
      setSelected(null)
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
          <CancelButton onClick={onCancel} />
          <SaveButton disabled={!dirty || busy || loading} loading={busy} onClick={save} />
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
            <ListSkeleton rows={3} label="Cargando accesos…" />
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
                    <span className="break-words text-sm font-semibold text-foreground">
                      {f.name}
                    </span>
                    <span className="break-words text-xs text-muted-foreground">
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
  const showToast = useToast()
  const [retrying, setRetrying] = useState(false)
  const [retryError, setRetryError] = useState<string | null>(null)
  const retry = async () => {
    if (!onRetry) return
    setRetrying(true)
    setRetryError(null)
    try {
      await onRetry()
      setSent(true)
      showToast(`Correo de acceso reenviado a ${email}`)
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
              <Button variant="outline" disabled={retrying} onClick={retry}>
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
    usuarios: allUsuarios,
    loading,
    error: fetchError,
    refetch,
    invite,
    update,
    remove,
  } = useUsuarios()
  const { facilityId } = useActiveFacility()
  const { permissions: facilityPermissions } = useFacilityPermissions(isAdmin)
  const data = useMemo(() => {
    if (!facilityId) return allUsuarios
    const usersWithExplicitPerms = new Set(facilityPermissions.map((p) => p.user))
    const allowedInFacility = new Set(
      facilityPermissions.filter((p) => p.facility === facilityId).map((p) => p.user),
    )
    return allUsuarios.filter((u) => {
      if (u.rol === 'Administrador') return true
      if (usersWithExplicitPerms.has(u._uuid)) return allowedInFacility.has(u._uuid)
      return true
    })
  }, [allUsuarios, facilityId, facilityPermissions])
  // Two independent rules that used to share one flag: how many users the plan
  // sells, and whether it sells the Colaborador role at all.
  // `limits.users` of /billing/status/ (cap, use, next plan), the same count the
  // backend rejects on. A status saved before it existed falls back to the plan
  // table and the rows on screen.
  const userCap = resolvePlanLimit(
    planStatus,
    'users',
    allUsuarios.length,
    !navigator.onLine || allUsuarios.some((u) => u.pending),
  )
  const userLimit = userCap?.limit ?? null
  const atUserLimit = userCap?.reached === true
  const [query, setQuery] = useState('')
  const [rolFilter, setRolFilter] = useState('all')
  const [estadoFilter, setEstado] = useState('all')
  const [sortKey, setSortKey] = useState<string | null>(null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [colFilters, setColFilters] = useState<Record<string, ColFilterVal>>({})
  const [modal, setModal, finishModal] = useModalHistory<ModalState>()
  // `/usuarios?invitar=1` (from the first-login guide) opens the invite form once.
  const [searchParams, setSearchParams] = useSearchParams()
  const wantsInvite = searchParams.get('invitar') === '1'
  const wantsVetTour = searchParams.get('tour') === 'veterinario'
  const { startSpotlight, stopTour } = useTour()
  const showToast = useToast()
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(id)
  }, [])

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
        if (Array.isArray(val)) {
          rows = rows.filter((r) => val.includes(String(r[col as keyof Usuario] ?? '')))
        } else {
          const v = String(val).toLowerCase()
          rows = rows.filter((r) =>
            String(r[col as keyof Usuario] ?? '')
              .toLowerCase()
              .includes(v),
          )
        }
      } else if (col === 'telefono') {
        if (Array.isArray(val)) {
          rows = rows.filter((r) => val.includes(r.telefono))
        } else {
          const v = String(val).replace(/\D/g, '')
          if (v) rows = rows.filter((r) => r.telefono.replace(/\D/g, '').includes(v))
        }
      } else if (col === 'position') {
        if (Array.isArray(val)) rows = rows.filter((r) => val.includes(r.position || SIN_CARGO))
      } else if (col === 'rol') {
        if (Array.isArray(val)) rows = rows.filter((r) => val.includes(r.rol))
      } else if (col === 'activo') {
        if (Array.isArray(val))
          rows = rows.filter((r) => val.includes(r.activo ? 'Activo' : 'Inactivo'))
      } else if (col === 'ingreso') {
        const rf = val as RangeFilter
        if (rf.min) rows = rows.filter((r) => !r.ingreso || r.ingreso >= rf.min)
        if (rf.max) rows = rows.filter((r) => !r.ingreso || r.ingreso <= rf.max)
      } else if (col === 'ultimoAcceso') {
        const rf = val as RangeFilter
        // A user with no access has no date to compare, so a range leaves them out.
        if (rf.min)
          rows = rows.filter((r) => !!r.ultimoAcceso && localDay(r.ultimoAcceso) >= rf.min)
        if (rf.max)
          rows = rows.filter((r) => !!r.ultimoAcceso && localDay(r.ultimoAcceso) <= rf.max)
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

  const idOptions = useMemo(
    () =>
      [...new Set(data.map((r) => r.id).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b, 'es', { numeric: true }),
      ),
    [data],
  )
  const nombreOptions = useMemo(
    () =>
      [...new Set(data.map((r) => r.nombre).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b, 'es'),
      ),
    [data],
  )
  const correoOptions = useMemo(
    () =>
      [...new Set(data.map((r) => r.correo).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b, 'es'),
      ),
    [data],
  )
  const telefonoOptions = useMemo(
    () =>
      [...new Set(data.map((r) => r.telefono).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b, 'es', { numeric: true }),
      ),
    [data],
  )

  const kpis = useMemo(
    () => ({
      total: data.length,
      admin: data.filter((r) => r.rol === 'Administrador').length,
      oper: data.filter((r) => r.rol === 'Operario').length,
      lect: data.filter((r) => r.rol === 'Colaborador').length,
      active: data.filter((r) => r.activo).length,
      pending: data.filter((r) => r.pending).length,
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

  const hasVet = useMemo(
    () => data.some((u) => u.position.trim().toLowerCase() === 'veterinario'),
    [data],
  )

  useEffect(() => {
    if (wantsVetTour) {
      setSearchParams({}, { replace: true })
      if (!getPrerequisiteTour()) {
        startPrerequisiteTour({ needLocation: false, needVet: true })
      }
    }
    if (loading || !isAdmin) return
    const flow = getPrerequisiteTour()
    if (!flow?.needVet) return

    if (hasVet) {
      clearPrerequisiteTour()
      stopTour?.()
      return
    }

    const timer = window.setTimeout(() => {
      if (modal?.kind === 'new') {
        if (!document.querySelector('[data-tour="invite-position-input"]')) return
        startSpotlight?.([
          {
            element: '[data-tour="invite-position-input"]',
            title: 'Asigna el cargo Veterinario',
            icon: 'user-plus',
            position: 'bottom',
            intro:
              'Escribe <strong>Veterinario</strong> en el cargo en la finca y completa los demás datos para enviar la invitación.',
          },
        ])
        return
      }
      if (modal) return
      if (!document.querySelector('[data-tour="invite-user-btn"]')) return
      startSpotlight?.([
        {
          element: '[data-tour="invite-user-btn"]',
          title: 'Agrega un veterinario',
          icon: 'user-plus',
          position: 'bottom',
          intro:
            'Haz clic en <strong>Invitar usuario</strong> y asígnale el cargo <strong>Veterinario</strong> para poder registrar en Salud Animal.',
        },
      ])
    }, 120)
    return () => {
      window.clearTimeout(timer)
      stopTour?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsVetTour, loading, isAdmin, hasVet, modal])

  if (loading) return <PageSkeleton label="Cargando usuarios…" cards={0} />
  if (fetchError) return <ErrorScreen message={fetchError} onRetry={refetch} />

  const hasFilter = !!(
    query ||
    rolFilter !== 'all' ||
    estadoFilter !== 'all' ||
    sortKey !== null ||
    Object.values(colFilters).some(
      (v) =>
        v &&
        (Array.isArray(v)
          ? v.length > 0
          : typeof v === 'object'
            ? (v as RangeFilter).min || (v as RangeFilter).max
            : String(v) !== ''),
    )
  )
  const clearAll = () => {
    setQuery('')
    setRolFilter('all')
    setEstado('all')
    setSortKey(null)
    setSortDir('asc')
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
        showToast(`Usuario ${row.nombre} reactivado`)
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

  const roleCards = ROLES.filter((r) => !noColaborador || r !== 'Colaborador')
  const roleCount: Record<Rol, number> = {
    Administrador: kpis.admin,
    Operario: kpis.oper,
    Colaborador: kpis.lect,
  }
  const usedSeats = userCap?.used ?? allUsuarios.length
  const freeSeats = userLimit !== null ? Math.max(userLimit - usedSeats, 0) : 0
  const planName = planStatus?.plan
    ? planStatus.plan.charAt(0).toUpperCase() + planStatus.plan.slice(1)
    : ''
  const currentUuid = getCurrentUserUuid()

  return (
    <div className="p-4 md:p-6 lg:p-8 space-y-4 md:space-y-6">
      {/* Filter popover backdrop */}

      <PageHeader
        title="Equipo y accesos"
        subtitle="Invita a las personas que trabajan contigo, asigna su rol y cargo, y activa o desactiva su acceso. El rol define qué módulos puede ver y modificar cada una."
        className="max-md:flex-col max-md:items-stretch"
        actions={
          <>
            <ClearFiltersButton onClick={clearAll} disabled={!hasFilter} />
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
                data-tour="invite-user-btn"
                iconLeft={<Icon name="user-plus" size={15} className="max-md:size-5" />}
                className="max-md:fixed max-md:right-4 max-md:bottom-[102px] max-md:z-30 max-md:h-13 max-md:rounded-[16px] max-md:px-5 max-md:text-base max-md:shadow-fab"
                onClick={() => {
                  stopTour?.()
                  guard(() =>
                    atUserLimit
                      ? setPlanLimit({ nextPlan: userCap?.next_plan ?? null })
                      : setModal({ kind: 'new' }),
                  )
                }}
              >
                <span className="md:hidden">Invitar</span>
                <span className="max-md:hidden">Invitar usuario</span>
              </Button>
            </span>
          </>
        }
      />

      <SummaryCards
        columns={userLimit !== null ? 3 : 2}
        tiles={[
          { value: kpis.total, label: 'Usuarios' },
          { value: `${kpis.active} de ${kpis.total}`, label: 'Activos' },
          userLimit !== null
            ? {
                value: `${freeSeats} de ${userLimit}`,
                label: 'Cupos libres',
                tone: atUserLimit ? 'error' : 'success',
              }
            : { value: kpis.total - kpis.active, label: 'Inactivos', tone: 'error' },
        ]}
      >
        {(open) => (
          <>
            <KpiCard
              label="Equipo"
              icon={<Icon name="users" size={20} />}
              value={userLimit !== null ? `${kpis.total} de ${userLimit}` : kpis.total}
              sub={`${userLimit !== null ? 'usuarios del plan' : kpis.total === 1 ? 'usuario' : 'usuarios'} · ${kpis.admin} ${kpis.admin === 1 ? 'administrador' : 'administradores'} · ${kpis.oper} ${kpis.oper === 1 ? 'operario' : 'operarios'}`}
            >
              <KpiDistribution
                label="Usuarios por rol"
                open={open}
                empty={<KpiEmpty>Ningún usuario registrado</KpiEmpty>}
                items={[
                  ...roleCards.map((r) => ({
                    key: r,
                    label: r,
                    count: roleCount[r],
                    icon: <Icon name={ROLE_ICON[r]} size={15} />,
                    tooltip: (
                      <ChartTooltip
                        title={r}
                        rows={[
                          ...data
                            .filter((user) => user.rol === r)
                            .slice(0, 6)
                            .map((user) => ({
                              label: user.nombre,
                              value: user.position?.trim() || 'Cargo sin registrar',
                            })),
                          ...(roleCount[r] > 6
                            ? [{ label: 'Más usuarios', value: `${roleCount[r] - 6} adicionales` }]
                            : []),
                        ]}
                      />
                    ),
                  })),
                  ...(userLimit !== null
                    ? [
                        {
                          key: 'libres',
                          label: 'Disponibles',
                          count: freeSeats,
                          barClass: 'bg-success',
                          chipClass: 'bg-success-100 text-success-foreground',
                          icon: <Icon name="circle-check" size={15} />,
                        },
                      ]
                    : []),
                ]}
              />
            </KpiCard>

            <KpiCard
              label="Acceso a la app"
              icon={<Icon name="power" size={20} />}
              status={{ kind: 'good', count: kpis.active }}
              value={`${kpis.active} de ${kpis.total}`}
              sub={`${kpis.total === 1 ? 'usuario' : 'usuarios'} con acceso · ${kpis.total - kpis.active} sin acceso`}
            >
              <KpiDistribution
                label="Usuarios por estado"
                open={open}
                empty={
                  <KpiEmpty>
                    {kpis.total === 0
                      ? 'Ningún usuario registrado'
                      : 'Ningún usuario con acceso a la app'}
                  </KpiEmpty>
                }
                note={
                  kpis.pending > 0
                    ? `Un usuario inactivo no puede entrar hasta que un administrador lo active. ${kpis.pending} ${kpis.pending === 1 ? 'cambio está' : 'cambios están'} sin enviar al servidor.`
                    : 'Un usuario inactivo no puede entrar hasta que un administrador lo active.'
                }
                items={[
                  {
                    key: 'activo',
                    label: 'Activos',
                    count: kpis.active,
                    barClass: 'bg-success',
                    chipClass: 'bg-success-100 text-success-foreground',
                    icon: <Icon name="circle-check" size={15} />,
                    tooltip: (
                      <ChartTooltip
                        title="Usuarios con acceso"
                        rows={data
                          .filter((user) => user.activo)
                          .slice(0, 6)
                          .map((user) => ({
                            label: user.nombre,
                            value: `${user.rol} · ${user.position?.trim() || 'Cargo sin registrar'}`,
                          }))}
                      />
                    ),
                  },
                  {
                    key: 'inactivo',
                    label: 'Inactivos',
                    count: kpis.total - kpis.active,
                    barClass: 'bg-destructive',
                    chipClass: 'bg-destructive-100 text-destructive-900',
                    icon: <Icon name="circle-off" size={15} />,
                    tooltip: (
                      <ChartTooltip
                        title="Usuarios sin acceso"
                        rows={data
                          .filter((user) => !user.activo)
                          .slice(0, 6)
                          .map((user) => ({
                            label: user.nombre,
                            value: `${user.rol} · ${user.position?.trim() || 'Cargo sin registrar'}`,
                          }))}
                      />
                    ),
                  },
                ]}
              />
            </KpiCard>

            {userLimit !== null && (
              <KpiCard
                label="Cupo del plan"
                icon={<Icon name="user-plus" size={20} />}
                status={
                  atUserLimit ? { kind: 'alert', count: 1 } : { kind: 'good', count: freeSeats }
                }
                value={`${freeSeats} de ${userLimit}`}
                sub={
                  atUserLimit
                    ? `cupos disponibles · cupo lleno en el plan ${planName}`
                    : `${freeSeats === 1 ? 'cupo disponible' : 'cupos disponibles'} en el plan ${planName} · ${usedSeats} ${usedSeats === 1 ? 'usado' : 'usados'}`
                }
              >
                <KpiDistribution
                  label="Cupo de usuarios del plan"
                  open={open}
                  empty={<KpiEmpty>Ningún usuario incluido en el cupo actual del plan</KpiEmpty>}
                  note="Cuenta todos los usuarios de la empresa, activos e inactivos."
                  items={[
                    {
                      key: 'libres',
                      label: 'Disponibles',
                      count: freeSeats,
                      barClass: 'bg-success',
                      chipClass: 'bg-success-100 text-success-foreground',
                      icon: <Icon name="circle-check" size={15} />,
                    },
                    {
                      key: 'usados',
                      label: 'Usados',
                      count: usedSeats,
                      barClass: atUserLimit ? 'bg-destructive' : undefined,
                      icon: <Icon name="user" size={15} />,
                    },
                  ]}
                />
              </KpiCard>
            )}
          </>
        )}
      </SummaryCards>

      <SectionCard title="Roles del equipo" className="min-h-0">
        <ul className="m-0 grid list-none grid-cols-1 p-0 md:grid-cols-2 lg:grid-cols-3">
          {roleCards.map((r) => (
            <li key={r}>
              <ListRow
                leading={
                  <span
                    className={cn(
                      'flex size-8 shrink-0 items-center justify-center rounded-[9px]',
                      categoryLook(ROLES.indexOf(r)).chip,
                    )}
                  >
                    <Icon name={ROLE_ICON[r]} size={15} />
                  </span>
                }
                title={r}
                meta={ROLE_CARD_DESCRIPTIONS[r]}
                className="h-full items-start border-b-0"
              />
            </li>
          ))}
        </ul>
      </SectionCard>

      {/* ── Search, chips, filters and sort ───────────────────────────────── */}
      <div className="flex flex-col gap-3 md:rounded-xl md:border md:border-border md:bg-white md:px-4 md:py-3.5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <SearchField
            variant="toolbar"
            placeholder="Buscar por nombre, correo, rol…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <ChipGroup
            className="md:gap-2"
            all={{
              active: rolFilter === 'all' && estadoFilter === 'all',
              count: kpis.total,
              onClick: () => {
                setRolFilter('all')
                setEstado('all')
              },
            }}
          >
            {roleCards.map((r) => (
              <Chip
                key={r}
                active={rolFilter === r}
                count={roleCount[r]}
                onClick={() => setRolFilter(rolFilter === r ? 'all' : r)}
                className="max-md:h-9"
              >
                {r}
              </Chip>
            ))}
          </ChipGroup>
        </div>
        <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between md:border-t md:border-border md:pt-3">
          <div className="flex gap-2 overflow-x-auto max-md:-mx-4 max-md:px-4 max-md:pb-0.5 md:flex-wrap">
            <FilterButton
              label="ID"
              kind="list"
              options={idOptions}
              value={colFilters['id'] ?? null}
              onChange={(v) => setColFilter('id', v)}
            />
            <FilterButton
              label="Nombre"
              kind="list"
              options={nombreOptions}
              value={colFilters['nombre'] ?? null}
              onChange={(v) => setColFilter('nombre', v)}
            />
            <FilterButton
              label="Cargo"
              kind="list"
              options={positions}
              value={colFilters['position'] ?? null}
              onChange={(v) => setColFilter('position', v)}
            />
            <FilterButton
              label="Correo"
              kind="list"
              options={correoOptions}
              value={colFilters['correo'] ?? null}
              onChange={(v) => setColFilter('correo', v)}
            />
            <FilterButton
              label="Teléfono"
              kind="list"
              options={telefonoOptions}
              value={colFilters['telefono'] ?? null}
              onChange={(v) => setColFilter('telefono', v)}
            />
            <FilterButton
              label="Rol"
              kind="list"
              options={noColaborador ? ROLES.filter((r) => r !== 'Colaborador') : ROLES}
              value={colFilters['rol'] ?? null}
              onChange={(v) => setColFilter('rol', v)}
            />
            <FilterButton
              label="Estado"
              kind="list"
              options={['Activo', 'Inactivo']}
              value={colFilters['activo'] ?? null}
              onChange={(v) => setColFilter('activo', v)}
            />
            <FilterButton
              label="Fecha de ingreso"
              kind="date"
              value={colFilters['ingreso'] ?? null}
              maxDate={TODAY}
              onChange={(v) => setColFilter('ingreso', v)}
            />
            <FilterButton
              label="Último acceso"
              kind="date"
              value={colFilters['ultimoAcceso'] ?? null}
              maxDate={TODAY}
              onChange={(v) => setColFilter('ultimoAcceso', v)}
            />
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="text-xs font-semibold text-muted-foreground">Ordenar</span>
            <div className="w-[170px]">
              <CustomSelect
                ariaLabel="Ordenar por"
                className="h-8 text-sm"
                value={sortKey ?? ''}
                onChange={(v) => {
                  setSortKey(v || null)
                  setSortDir('asc')
                }}
                options={SORT_OPTIONS}
              />
            </div>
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
          <EmptyState
            icon="users"
            title="Sin usuarios"
            description="No hay usuarios que coincidan con los filtros actuales."
            filtered
            action={hasFilter && <ClearFiltersButton size="sm" onClick={clearAll} />}
          />
        </div>
      ) : (
        <ul className="m-0 grid list-none grid-cols-1 gap-4 p-0 md:grid-cols-2 md:gap-5 xl:grid-cols-3">
          {filtered.map((r) => {
            const ua = formatLastAccess(r.ultimoAcceso, now)
            return (
              <li
                key={r._uuid}
                className={cn(
                  'flex flex-col rounded-xl border bg-white p-6 transition-shadow duration-[120ms] hover:shadow-md',
                  // An administrator stands out from the rest of the team.
                  r.rol === 'Administrador'
                    ? 'border-primary-100 bg-primary-50 ring-1 ring-primary-100'
                    : 'border-border',
                  !r.activo && 'opacity-60',
                )}
              >
                <div className="flex items-start gap-4">
                  <UserAvatar u={r} size={64} />
                  <div className="flex min-w-0 flex-1 flex-col gap-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-col">
                        <p className="m-0 flex flex-wrap items-center gap-1.5 text-lg leading-snug font-semibold text-foreground">
                          <span className="break-words">{r.nombre}</span>
                          <DirtyIndicator isDirty={r.pending} />
                          {r._uuid === currentUuid && (
                            <span className="shrink-0 rounded-sm bg-muted px-1.5 py-px text-2xs font-semibold text-muted-foreground">
                              Tú
                            </span>
                          )}
                        </p>
                        <p
                          className={cn(
                            'm-0 mt-0.5 flex items-start gap-1.5 text-sm font-semibold',
                            r.position ? 'text-primary' : 'text-muted-foreground italic',
                          )}
                        >
                          <Icon name="briefcase" size={14} className="mt-0.5 shrink-0" />
                          <span className="break-words">{r.position || SIN_CARGO}</span>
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
                <dl className="m-0 mt-5 grid gap-3 border-t border-muted pt-4 text-sm">
                  {(r.correo || r.telefono) && (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="flex min-w-0 items-start gap-2 text-foreground">
                        <dt className="sr-only">Correo</dt>
                        <Icon
                          name="mail"
                          size={15}
                          className="mt-0.5 shrink-0 text-muted-foreground"
                        />
                        <dd className="m-0 min-w-0 break-all" title={r.correo}>
                          {r.correo || '-'}
                        </dd>
                      </div>
                      <div className="flex min-w-0 items-start gap-2 text-foreground">
                        <dt className="sr-only">Teléfono</dt>
                        <Icon
                          name="phone"
                          size={15}
                          className="mt-0.5 shrink-0 text-muted-foreground"
                        />
                        <dd className="m-0 min-w-0 break-words tabular-nums">
                          {r.telefono || '-'}
                        </dd>
                      </div>
                    </div>
                  )}
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-muted-foreground">
                    <dt>ID</dt>
                    <dd className="m-0 font-mono text-foreground">{r.id}</dd>
                  </div>
                  {r.ingreso && (
                    <div className="flex flex-wrap items-baseline justify-between gap-2 text-muted-foreground">
                      <dt>Ingreso</dt>
                      <dd className="m-0 tabular-nums text-foreground">{fmtDate(r.ingreso)}</dd>
                    </div>
                  )}
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-muted-foreground">
                    <dt>Último acceso</dt>
                    <dd className="m-0 text-right tabular-nums text-foreground">
                      {ua ? (
                        <>
                          {ua.abs} <span className="text-muted-foreground">({ua.rel})</span>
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
      {hasFilter && (
        <div className="flex items-center justify-between px-1 text-sm text-muted-foreground">
          <span>
            {filtered.length < data.length &&
              `Mostrando ${filtered.length} de ${data.length} usuarios`}
          </span>
          <ClearFiltersButton size="sm" onClick={clearAll} />
        </div>
      )}

      {/* Modals */}
      {modal?.kind === 'new' && (
        <InviteForm
          existingIds={allUsuarios.map((r) => r.id)}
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
              showToast(
                result.queued
                  ? `Invitación de ${u.nombre} guardada sin conexión`
                  : result.invitationSent
                    ? `Invitación enviada a ${u.nombre}`
                    : `Usuario ${u.nombre} creado, pero no se pudo enviar la invitación`,
                result.queued || result.invitationSent ? 'ok' : 'error',
              )
            } catch (e) {
              // 400 `plan_limit_reached`: the cap was hit between the status
              // and the click (another admin invited first). Same modal as the
              // button, with the `next_plan` the backend sent.
              const limit = planLimitReached(e)
              if (limit) {
                finishModal()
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
              finishModal()
              showToast(`Usuario ${u.nombre} actualizado`)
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
              finishModal()
              showToast(`Rol de ${u.nombre} cambiado a ${u.rol}`)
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
              <CancelButton onClick={() => setModal(null)} />
              <Button
                variant="danger-solid"
                iconLeft={<Icon name="power" size={15} />}
                onClick={async () => {
                  try {
                    await update({ ...modal.row, activo: false })
                    finishModal()
                    showToast(`Usuario ${modal.row.nombre} desactivado`)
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
        <DeleteConfirmModal
          title="Eliminar usuario"
          question={
            <>
              ¿Seguro que quieres eliminar a <strong>{modal.row.nombre}</strong> ({modal.row.correo}
              ) del sistema? Perderá acceso inmediatamente.
            </>
          }
          guidance="Úsalo solo si lo invitaste por error o ya no trabaja contigo. Si solo quieres quitarle el acceso, desactívalo: así no pierdes nada."
          onCancel={() => setModal(null)}
          onConfirm={async () => {
            try {
              await remove(modal.row._uuid)
              finishModal()
              showToast(`Usuario ${modal.row.nombre} eliminado`)
            } catch (e) {
              showToast(e instanceof Error ? e.message : String(e), 'error')
            }
          }}
        >
          <UserHeader u={modal.row} />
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
            </ul>
          </div>
        </DeleteConfirmModal>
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
