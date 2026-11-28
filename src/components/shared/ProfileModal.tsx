import React, { useEffect, useId, useRef, useState } from 'react'
import { ModalLayer } from '@/components/molecules/modal-layer'
import { TextAction } from '@/components/ui/text-action'
import { FormGrid, FormGridWide } from '@/components/molecules/form-grid'
import { NotesInput } from '@/components/molecules/form-modal'
import {
  controlledFieldIsFilled,
  useReportRequiredField,
  withInvalidControl,
} from '@/components/molecules/form-validity'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { InfoTip } from '@/components/ui/info-tip'
import {
  PLAN_DISPLAY_NAME,
  PLAN_HIGHLIGHTS,
  PROFESSIONAL_WAITLIST_URL,
  isPlanSellable,
  isPlanWaitlisted,
} from '@/lib/plan'
import { CancelButton, SaveButton } from '@/components/ui/action-buttons'
import { Icon } from '@/components/ui/icon'
import { Input } from '@/components/ui/input'
import { PhoneInput } from '@/components/ui/phone-input'
import { DocumentField } from '@/components/shared/document-field'
import { documentError, toDocumentType } from '@/lib/document'
import { filterNit, nitError } from '@/lib/nit'
import { UserPhoto } from '@/components/ui/user-photo'
import { useMyAvatar } from '@/hooks/useMyAvatar'
import { useTour } from '@/hooks/useTour'
import { phoneError } from '@/lib/phone'
import { isValidEmail, normalizeEmail } from '@/lib/email'
import { REQUIRED_MSG, isBlank } from '@/lib/requiredFields'
import {
  filteredInput,
  filterAddressText,
  filterCompanyText,
  filterJobTitle,
  filterPersonName,
} from '@/lib/textRules'
import { Label } from '@/components/ui/label'
import { Notice } from '@/components/molecules/notice'
import { VerificationSection } from '@/components/shared/VerificationSection'
import { AppSection } from '@/components/shared/AppSection'
import {
  AVATAR_ACCEPT,
  avatarFileError,
  deleteAvatar,
  updateMe,
  uploadAvatar,
} from '@/features/usuarios/usuariosService'
import { cacheMerge } from '@/lib/pendingActions'
import { changePassword, fetchWithAuth } from '@/services/auth'
import { useConnectionGuard } from '@/hooks/useConnectionGuard'
import { PASSWORD_NEEDS_CONNECTION } from '@/components/shared/needsConnectionCopy'
import { isStrongPassword, passwordChecks } from '@/lib/password'
import type { BackendUser, ProfileDraft } from '@/features/usuarios/types'
import { useEscapeToClose } from '@/hooks/useEscapeToClose'

const ROLE_LABEL: Record<string, string> = {
  admin: 'Administrador',
  operator: 'Operario',
  readonly: 'Colaborador',
}

const fldCls = 'h-[42px] rounded-[10px] max-md:h-12 max-md:rounded-xl'

function Field({
  label,
  className,
  required,
  optional,
  children,
}: {
  label: string
  className?: string
  required?: boolean
  optional?: boolean
  children: (id: string) => React.ReactNode
}) {
  const id = useId()
  const control = children(id)
  const filled = controlledFieldIsFilled(control)
  useReportRequiredField(id, Boolean(required), filled)
  const missingRequired = Boolean(required) && filled === false
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <Label
        htmlFor={id}
        required={required}
        optional={optional}
        className="mb-0 text-muted-foreground"
      >
        {label}
      </Label>
      {withInvalidControl(control, missingRequired)}
    </div>
  )
}

function FooterBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex shrink-0 justify-end gap-2.5 border-t border-border bg-muted px-6 py-3.5 max-md:pb-[30px] [&>button]:max-md:flex-1">
      {children}
    </div>
  )
}

/** Same chip and tone per role as the Usuarios module. */
function RoleBadge({ role }: { role: string }) {
  const tone = role === 'Administrador' ? 'success' : role === 'Operario' ? 'warning' : 'neutral'
  return (
    <Badge tone={tone} dot={false}>
      {role}
    </Badge>
  )
}

type Tab = 'personal' | 'empresarial' | 'password'

export function ProfileModal({
  onClose,
  onSave,
  onNotify,
  highlightPasswordTab = false,
}: {
  onClose: () => void
  onSave: (msg: string, kind?: 'ok' | 'error') => void
  /** A message that leaves the modal open (the photo was changed). */
  onNotify?: (msg: string, kind?: 'ok' | 'error') => void
  /** Highlights the Password tab with the Tour tooltip when opened from the Google password banner. */
  highlightPasswordTab?: boolean
}) {
  useEscapeToClose(onClose)
  const { blockedOffline, modal: connectionModal } = useConnectionGuard(PASSWORD_NEEDS_CONNECTION)
  const { startSpotlight, stopTour } = useTour()
  const [tab, setTab] = useState<Tab>('personal')
  const [planStatus, setPlanStatus] = useState<{
    plan: string
    is_trial: boolean
    trial_ends_at: string | null
    trial_expired: boolean
    days_remaining: number | null
  } | null>(null)

  const emptyDraft: ProfileDraft = {
    nombre: '',
    correo: '',
    rol: '',
    phone: '',
    position: '',
    documento_tipo: '',
    documento: '',
    notes: '',
    company_direction: '',
    nit: '',
    farm_name: '',
  }

  const [profile, setP] = useState<ProfileDraft>(emptyDraft)
  const [initialProfile, setInitialProfile] = useState<ProfileDraft | null>(null)
  const [serverAvatar, setServerAvatar] = useState<string | null | undefined>(undefined)
  const avatarUrl = useMyAvatar(serverAvatar)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const onPhotoPicked = async (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = ''
    if (!file) return
    setPhotoError(null)
    const problem = await avatarFileError(file)
    if (problem) {
      setPhotoError(problem)
      return
    }
    setPhotoBusy(true)
    try {
      await uploadAvatar(file)
      onNotify?.('Foto actualizada')
    } catch (e) {
      setPhotoError(e instanceof Error ? e.message : String(e))
    } finally {
      setPhotoBusy(false)
    }
  }

  const onPhotoRemoved = async () => {
    setPhotoError(null)
    setPhotoBusy(true)
    try {
      await deleteAvatar()
      onNotify?.('Foto eliminada')
    } catch (e) {
      setPhotoError(e instanceof Error ? e.message : String(e))
    } finally {
      setPhotoBusy(false)
    }
  }

  const setF = (k: keyof Omit<ProfileDraft, 'rol'>, v: string) => setP((p) => ({ ...p, [k]: v }))

  const [pw, setPw] = useState({ current: '', next: '', confirm: '' })
  const [pwError, setPwE] = useState<string | null>(null)
  const [showPw, setShowPw] = useState(false)
  // Missing field (older backend or cached profile) counts as true: the current behavior.
  const [hasPassword, setHasPassword] = useState(true)
  const setPwF = (k: keyof typeof pw, v: string) => setPw((p) => ({ ...p, [k]: v }))

  const isAdmin = (() => {
    try {
      const t = localStorage.getItem('tc_access') ?? sessionStorage.getItem('tc_access')
      if (!t) return false
      return JSON.parse(atob(t.split('.')[1])).role === 'admin'
    } catch {
      return false
    }
  })()

  useEffect(() => {
    fetchWithAuth('/api/v1/billing/status/')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setPlanStatus(data)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    fetchWithAuth('/api/v1/auth/users/me/')
      .then((r) => (r.ok ? r.json() : null))
      .then((u: BackendUser | null) => {
        if (!u) return
        const mapped: ProfileDraft = {
          nombre: u.full_name ?? '',
          correo: u.email ?? '',
          rol: ROLE_LABEL[u.role] ?? u.role ?? '',
          phone: u.phone ?? '',
          position: u.position ?? '',
          documento_tipo: toDocumentType(u.documento_tipo),
          documento: u.documento ?? '',
          notes: u.notes ?? '',
          company_direction: u.company_direction ?? '',
          nit: u.nit ?? '',
          farm_name: u.farm_name ?? '',
        }
        setP(mapped)
        setInitialProfile({ ...mapped })
        setServerAvatar(u.avatar ?? null)
        setHasPassword(u.has_usable_password !== false)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (!highlightPasswordTab) return
    const timer = window.setTimeout(() => {
      if (!document.querySelector('[data-tour="profile-password-tab"]')) return
      startSpotlight?.([
        {
          element: '[data-tour="profile-password-tab"]',
          title: 'Agrega tu contraseña',
          icon: 'key-round',
          position: 'bottom',
          intro:
            'Entra a la pestaña <strong>Contraseña</strong> para crear tu clave y poder iniciar sesión también con tu correo.',
        },
      ])
    }, 180)
    return () => {
      window.clearTimeout(timer)
      stopTour?.()
    }
  }, [highlightPasswordTab, startSpotlight, stopTour])

  const emailChanged =
    initialProfile !== null &&
    normalizeEmail(profile.correo) !== normalizeEmail(initialProfile.correo)
  const personalDirty =
    initialProfile !== null &&
    ((isAdmin && profile.nombre.trim() !== initialProfile.nombre.trim()) ||
      emailChanged ||
      profile.position !== initialProfile.position ||
      profile.phone !== initialProfile.phone ||
      profile.documento !== initialProfile.documento ||
      profile.documento_tipo !== initialProfile.documento_tipo ||
      profile.notes !== initialProfile.notes)
  const businessDirty =
    initialProfile !== null &&
    (profile.company_direction !== initialProfile.company_direction ||
      profile.nit !== initialProfile.nit ||
      profile.farm_name !== initialProfile.farm_name)

  // A phone or document saved before the dial code and the type existed is only checked once
  // it is edited, so a profile with an old value can still save its other fields.
  const phoneMsg =
    initialProfile && profile.phone !== initialProfile.phone ? phoneError(profile.phone) : null
  const docMsg =
    initialProfile &&
    (profile.documento !== initialProfile.documento ||
      profile.documento_tipo !== initialProfile.documento_tipo)
      ? documentError(profile.documento_tipo, profile.documento)
      : null
  // Only an administrator edits the name, and it can never be saved empty.
  const nameMsg = isAdmin && initialProfile && isBlank(profile.nombre) ? REQUIRED_MSG : null
  // Any role can change its own email; it is only checked once it is edited.
  const emailMsg =
    emailChanged && isBlank(profile.correo)
      ? REQUIRED_MSG
      : emailChanged && !isValidEmail(profile.correo)
        ? 'Escribe un correo válido.'
        : null
  const personalValid = !phoneMsg && !docMsg && !nameMsg && !emailMsg
  // A NIT saved before the check digit was verified is only checked once it is edited.
  const nitMsg = initialProfile && profile.nit !== initialProfile.nit ? nitError(profile.nit) : null

  const pwMatch = pw.next === pw.confirm && pw.confirm.length > 0
  const pwValid = (!hasPassword || pw.current.length > 0) && isStrongPassword(pw.next) && pwMatch

  const tabCls = (active: boolean) =>
    cn(
      'flex h-11 -mb-px shrink-0 items-center gap-2 border-b-2 px-4 text-md font-semibold whitespace-nowrap cursor-pointer',
      'transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
      active
        ? 'border-primary text-primary'
        : 'border-transparent text-muted-foreground hover:text-foreground',
    )

  const reqItem = (ok: boolean, label: string) => (
    <div className="flex items-center gap-1.5 text-xs">
      <Icon
        name={ok ? 'check' : 'x'}
        size={14}
        className={ok ? 'text-success-foreground' : 'text-placeholder'}
      />
      <span className={ok ? 'text-success-foreground' : 'text-muted-foreground'}>{label}</span>
    </div>
  )

  const planKey = planStatus ? planStatus.plan.toLowerCase() : ''
  const planLabel = planStatus
    ? (PLAN_DISPLAY_NAME[planStatus.plan.toUpperCase()] ??
      planStatus.plan.charAt(0).toUpperCase() + planStatus.plan.slice(1).toLowerCase())
    : ''

  return (
    <ModalLayer
      role="dialog"
      aria-modal="true"
      aria-label="Editar perfil"
      className="z-[300] bg-primary-900/40 md:p-6"
      onBackdropClick={onClose}
    >
      <div
        className="flex h-full w-full flex-col overflow-hidden bg-white shadow-xl max-md:pt-12 md:h-auto md:max-h-full md:max-w-[620px] md:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 border-b border-border px-6 pt-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 className="m-0 text-xl font-bold tracking-[-0.01em] text-foreground">
                Editar perfil
              </h2>
              <p className="m-0 text-sm text-muted-foreground">
                Actualiza tu información personal y credenciales.
              </p>
            </div>
          </div>
          <div className="mt-3.5 flex">
            <button
              type="button"
              className={tabCls(tab === 'personal')}
              onClick={() => setTab('personal')}
            >
              <Icon name="user" size={16} />
              Personal
            </button>
            <button
              type="button"
              className={tabCls(tab === 'empresarial')}
              onClick={() => setTab('empresarial')}
            >
              <Icon name="building-2" size={16} />
              Empresarial
            </button>
            <button
              type="button"
              data-tour="profile-password-tab"
              className={tabCls(tab === 'password')}
              onClick={() => {
                setTab('password')
                stopTour?.()
              }}
            >
              <Icon name="key-round" size={16} />
              Contraseña
            </button>
          </div>
        </div>

        {/* Tab: Personal */}
        {tab === 'personal' && (
          <div key="personal" className="flex flex-1 animate-tc-fade-up flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto px-6 py-[22px]">
              {/* Photo, name, role and plan */}
              <div className="mb-[22px] flex items-center gap-4 max-[420px]:flex-col max-[420px]:items-start">
                <div className="relative shrink-0">
                  <UserPhoto
                    src={avatarUrl}
                    name={profile.nombre}
                    size={88}
                    tone="brand"
                    className="border-2 border-border"
                  />
                  <button
                    type="button"
                    aria-label={avatarUrl ? 'Cambiar foto' : 'Subir foto'}
                    title={avatarUrl ? 'Cambiar foto' : 'Subir foto'}
                    disabled={photoBusy}
                    onClick={() => fileRef.current?.click()}
                    className="absolute -right-0.5 -bottom-0.5 flex size-8 cursor-pointer items-center justify-center rounded-pill border-2 border-white bg-primary text-white shadow-md transition-colors hover:bg-primary-700 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-wait disabled:opacity-70"
                  >
                    <Icon
                      name={photoBusy ? 'loader-circle' : 'camera'}
                      size={15}
                      className={photoBusy ? 'animate-spin' : undefined}
                    />
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept={AVATAR_ACCEPT}
                    className="hidden"
                    aria-hidden="true"
                    tabIndex={-1}
                    onChange={(e) => void onPhotoPicked(e.target.files?.[0])}
                  />
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-lg leading-tight font-semibold text-foreground">
                      {profile.nombre || '-'}
                    </span>
                    {profile.rol && <RoleBadge role={profile.rol} />}
                  </div>
                  {planStatus && (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                      <span
                        className={cn(
                          'inline-flex items-center rounded-pill border px-2 py-0.5 font-semibold',
                          planStatus.is_trial && 'border-info-300 bg-info-100 text-info-foreground',
                          !planStatus.is_trial &&
                            planKey === 'semilla' &&
                            'border-success-300 bg-success-100 text-success-foreground',
                          !planStatus.is_trial &&
                            planKey === 'profesional' &&
                            'border-primary-200 bg-primary-50 text-primary',
                          !planStatus.is_trial &&
                            planKey === 'enterprise' &&
                            'border-orange-300 bg-orange-100 text-orange-700',
                        )}
                      >
                        Plan {planLabel}
                      </span>
                      {isAdmin && PLAN_HIGHLIGHTS[planKey] && (
                        <InfoTip label={`Qué trae el plan ${planLabel}`}>
                          <span className="mb-1 block font-semibold">
                            Plan {planLabel} incluye:
                          </span>
                          <ul className="m-0 list-disc space-y-0.5 pl-4">
                            {PLAN_HIGHLIGHTS[planKey].map((item) => (
                              <li key={item}>{item}</li>
                            ))}
                          </ul>
                        </InfoTip>
                      )}
                      {planStatus.is_trial && (
                        <span className="text-muted-foreground">Prueba gratuita</span>
                      )}
                      {planStatus.is_trial && planStatus.trial_ends_at && (
                        <span
                          className={cn(
                            planStatus.days_remaining !== null && planStatus.days_remaining <= 7
                              ? 'font-semibold text-orange-700'
                              : 'text-muted-foreground',
                          )}
                        >
                          Vence el{' '}
                          {new Date(planStatus.trial_ends_at).toLocaleDateString('es-CO', {
                            day: '2-digit',
                            month: 'long',
                            year: 'numeric',
                          })}
                          {planStatus.days_remaining !== null &&
                            ` (${planStatus.days_remaining} día${planStatus.days_remaining !== 1 ? 's' : ''})`}
                        </span>
                      )}
                      {isAdmin &&
                        (planStatus.is_trial || planKey === 'semilla') &&
                        (isPlanSellable('profesional') || isPlanWaitlisted('profesional')) && (
                          <a
                            href={
                              isPlanWaitlisted('profesional')
                                ? PROFESSIONAL_WAITLIST_URL
                                : 'https://terracoreapp.co/#precios'
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-accent underline underline-offset-2 hover:no-underline"
                          >
                            <Icon name="sparkles" size={12} />
                            {isPlanWaitlisted('profesional')
                              ? 'Lista de espera de Profesional'
                              : 'Probar Profesional'}
                          </a>
                        )}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <TextAction
                      disabled={photoBusy}
                      onClick={() => fileRef.current?.click()}
                      icon={<Icon name="image-up" size={13} />}
                      className="text-xs"
                    >
                      {avatarUrl ? 'Cambiar foto' : 'Subir foto'}
                    </TextAction>
                    {avatarUrl && (
                      <TextAction
                        disabled={photoBusy}
                        onClick={() => void onPhotoRemoved()}
                        icon={<Icon name="trash-2" size={13} />}
                        className="text-xs text-destructive-900 hover:text-destructive-900"
                      >
                        Quitar foto
                      </TextAction>
                    )}
                    <span className="text-muted-foreground">JPG, PNG o WEBP, hasta 2 MB.</span>
                  </div>
                  {photoError && (
                    <span role="alert" className="text-xs font-medium text-destructive-900">
                      {photoError}
                    </span>
                  )}
                </div>
              </div>

              <FormGrid>
                <Field label="Nombre completo" required={isAdmin}>
                  {(id) => (
                    <>
                      <Input
                        id={id}
                        className={fldCls}
                        {...(isAdmin
                          ? {
                              placeholder: 'Ej. Carlos Mejía',
                              invalid: Boolean(nameMsg),
                              ...filteredInput(filterPersonName, (v) => setF('nombre', v)),
                            }
                          : { iconLeft: <Icon name="lock" size={14} /> })}
                        value={profile.nombre}
                        disabled={!isAdmin}
                      />
                      {nameMsg && (
                        <span className="text-xs font-medium text-destructive-900">{nameMsg}</span>
                      )}
                    </>
                  )}
                </Field>
                <Field label="Cargo">
                  {(id) => (
                    <Input
                      id={id}
                      className={fldCls}
                      placeholder="Capataz, Veterinario…"
                      value={profile.position}
                      {...filteredInput(filterJobTitle, (v) => setF('position', v))}
                      disabled={!isAdmin}
                    />
                  )}
                </Field>
                <Field label="Correo electrónico" required>
                  {(id) => (
                    <>
                      <Input
                        id={id}
                        type="email"
                        className={fldCls}
                        placeholder="correo@ejemplo.com"
                        value={profile.correo}
                        invalid={Boolean(emailMsg)}
                        onChange={(e) => setF('correo', e.target.value)}
                      />
                      {emailMsg && (
                        <span className="text-xs font-medium text-destructive-900">{emailMsg}</span>
                      )}
                    </>
                  )}
                </Field>
                <Field label="Teléfono">
                  {(id) => (
                    <>
                      <PhoneInput
                        id={id}
                        className={fldCls}
                        value={profile.phone}
                        onChange={(v) => setF('phone', v)}
                        invalid={Boolean(phoneMsg)}
                        disabled={!isAdmin}
                      />
                      {phoneMsg && (
                        <span className="text-xs font-medium text-destructive-900">{phoneMsg}</span>
                      )}
                    </>
                  )}
                </Field>
                <FormGridWide>
                  <Field label="Documento de identidad">
                    {(id) => (
                      <>
                        <DocumentField
                          sideBySide
                          numberId={id}
                          className={fldCls}
                          type={profile.documento_tipo}
                          number={profile.documento}
                          onType={(t) => setF('documento_tipo', t)}
                          onNumber={(n) => setF('documento', n)}
                          invalid={Boolean(docMsg)}
                        />
                        {docMsg && (
                          <span className="text-xs font-medium text-destructive-900">{docMsg}</span>
                        )}
                      </>
                    )}
                  </Field>
                </FormGridWide>
                <Field label="Notas" optional>
                  {(id) => (
                    <NotesInput
                      id={id}
                      maxLength={500}
                      placeholder="Notas internas del usuario…"
                      value={profile.notes}
                      onChange={(e) => setF('notes', e.target.value)}
                    />
                  )}
                </Field>
              </FormGrid>
              <p className="mt-3.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                <Icon name="info" size={14} />
                Solo un administrador puede editar nombre, cargo y teléfono.
              </p>
              <AppSection />
            </div>
            <FooterBar>
              <CancelButton onClick={onClose} />
              <SaveButton
                disabled={!personalDirty || !personalValid}
                onClick={async () => {
                  try {
                    await updateMe({
                      ...(isAdmin ? { full_name: profile.nombre } : {}),
                      ...(emailChanged ? { email: profile.correo } : {}),
                      phone: profile.phone,
                      position: profile.position,
                      documento: profile.documento,
                      documento_tipo: profile.documento_tipo,
                      notes: profile.notes,
                    })
                    setInitialProfile((current) =>
                      current
                        ? {
                            ...current,
                            nombre: profile.nombre,
                            correo: profile.correo,
                            phone: profile.phone,
                            position: profile.position,
                            documento: profile.documento,
                            documento_tipo: profile.documento_tipo,
                            notes: profile.notes,
                          }
                        : current,
                    )
                    window.dispatchEvent(new CustomEvent('tc:profile-updated'))
                    onSave('Perfil actualizado correctamente')
                    onClose()
                  } catch (e) {
                    onSave(e instanceof Error ? e.message : String(e), 'error')
                  }
                }}
              />
            </FooterBar>
          </div>
        )}

        {/* Tab: Empresarial */}
        {tab === 'empresarial' && (
          <div
            key="empresarial"
            className="flex flex-1 animate-tc-fade-up flex-col overflow-hidden"
          >
            <div className="flex-1 overflow-y-auto px-6 py-[22px]">
              <FormGrid>
                <Field label="Nombre de la finca / empresa">
                  {(id) => (
                    <Input
                      id={id}
                      className={fldCls}
                      value={profile.farm_name}
                      {...filteredInput(filterCompanyText, (v) => setF('farm_name', v))}
                      disabled={!isAdmin}
                    />
                  )}
                </Field>
                <Field label="NIT (opcional)">
                  {(id) => (
                    <>
                      <Input
                        id={id}
                        className={fldCls}
                        placeholder="900123456-7"
                        inputMode="numeric"
                        value={profile.nit}
                        invalid={Boolean(nitMsg)}
                        onChange={(e) => setF('nit', filterNit(e.target.value))}
                        disabled={!isAdmin}
                      />
                      <span
                        className={cn(
                          'text-xs',
                          nitMsg ? 'font-medium text-destructive-900' : 'text-muted-foreground',
                        )}
                      >
                        {nitMsg ?? 'Con el dígito de verificación después del guion.'}
                      </span>
                    </>
                  )}
                </Field>
                <Field label="Dirección empresa" className="md:col-span-2">
                  {(id) => (
                    <Input
                      id={id}
                      className={fldCls}
                      placeholder="Calle, ciudad, departamento"
                      value={profile.company_direction}
                      {...filteredInput(filterAddressText, (v) => setF('company_direction', v))}
                      disabled={!isAdmin}
                    />
                  )}
                </Field>
              </FormGrid>
              <p className="mt-3.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                <Icon name="file-text" size={14} />
                Estos datos aparecen en exportaciones y estados financieros.
              </p>
              {isAdmin && <VerificationSection hasNit={Boolean(initialProfile?.nit)} />}
            </div>
            <FooterBar>
              <CancelButton onClick={onClose} />
              <SaveButton
                disabled={!businessDirty || Boolean(nitMsg)}
                onClick={async () => {
                  try {
                    await updateMe({
                      company_direction: profile.company_direction,
                      nit: profile.nit,
                      farm_name: profile.farm_name,
                    })
                    setInitialProfile((current) =>
                      current
                        ? {
                            ...current,
                            company_direction: profile.company_direction,
                            nit: profile.nit,
                            farm_name: profile.farm_name,
                          }
                        : current,
                    )
                    window.dispatchEvent(new CustomEvent('tc:profile-updated'))
                    onSave('Información empresarial actualizada')
                    onClose()
                  } catch (e) {
                    onSave(e instanceof Error ? e.message : String(e), 'error')
                  }
                }}
              />
            </FooterBar>
          </div>
        )}

        {/* Tab: Contraseña */}
        {tab === 'password' && (
          <div key="password" className="flex flex-1 animate-tc-fade-up flex-col overflow-hidden">
            <div className="flex flex-1 flex-col gap-3.5 overflow-y-auto px-6 py-[22px]">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
                >
                  <Icon name={showPw ? 'eye-off' : 'eye'} size={14} />
                  {showPw ? 'Ocultar' : 'Mostrar'} contraseñas
                </button>
              </div>
              {hasPassword ? (
                <Field label="Contraseña actual">
                  {(id) => (
                    <Input
                      id={id}
                      className={fldCls}
                      type={showPw ? 'text' : 'password'}
                      placeholder="••••••••"
                      value={pw.current}
                      onChange={(e) => setPwF('current', e.target.value)}
                    />
                  )}
                </Field>
              ) : (
                <Notice tone="info" icon={<Icon name="info" size={16} />}>
                  Entraste con Google y aún no tienes contraseña. Crea una para poder ingresar
                  también con tu correo.
                </Notice>
              )}
              <Field label="Nueva contraseña">
                {(id) => (
                  <Input
                    id={id}
                    className={fldCls}
                    type={showPw ? 'text' : 'password'}
                    placeholder="••••••••"
                    value={pw.next}
                    onChange={(e) => setPwF('next', e.target.value)}
                  />
                )}
              </Field>
              <Field label="Confirmar nueva contraseña">
                {(id) => (
                  <>
                    <Input
                      id={id}
                      className={fldCls}
                      invalid={pw.confirm.length > 0 && !pwMatch}
                      type={showPw ? 'text' : 'password'}
                      placeholder="••••••••"
                      value={pw.confirm}
                      onChange={(e) => setPwF('confirm', e.target.value)}
                    />
                    {pw.confirm.length > 0 && !pwMatch && (
                      <span className="text-xs font-medium text-destructive-900">
                        Las contraseñas no coinciden.
                      </span>
                    )}
                  </>
                )}
              </Field>
              <div className="rounded-xl bg-muted px-4 py-3">
                <p className="mb-2.5 text-xs font-semibold text-muted-foreground">
                  Tu contraseña debe tener:
                </p>
                <div className="grid grid-cols-1 gap-x-4 gap-y-1.5 min-[400px]:grid-cols-2">
                  {passwordChecks(pw.next).map(({ rule, ok }) => (
                    <React.Fragment key={rule.key}>{reqItem(ok, rule.label)}</React.Fragment>
                  ))}
                </div>
              </div>
              {pwError && (
                <Notice tone="error" icon={<Icon name="circle-alert" size={16} />}>
                  {pwError}
                </Notice>
              )}
            </div>
            <FooterBar>
              <CancelButton onClick={onClose} />
              <SaveButton
                disabled={!pwValid}
                onClick={async () => {
                  if (!pwValid || blockedOffline()) return
                  setPwE(null)
                  try {
                    await changePassword(hasPassword ? pw.current : null, pw.next)
                    if (!hasPassword) {
                      // The saved profile must stop saying "no password" for the next offline open.
                      await cacheMerge('/api/v1/auth/users/me/', {
                        has_usable_password: true,
                      }).catch(() => {})
                      setHasPassword(true)
                      window.dispatchEvent(new CustomEvent('tc:profile-updated'))
                    }
                    onSave(hasPassword ? 'Contraseña actualizada' : 'Contraseña creada')
                    onClose()
                  } catch (e) {
                    setPwE(e instanceof Error ? e.message : String(e))
                  }
                }}
              />
            </FooterBar>
          </div>
        )}
      </div>
      {connectionModal}
    </ModalLayer>
  )
}
