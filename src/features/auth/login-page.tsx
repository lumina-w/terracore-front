import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Cloud,
  FileText,
  KeyRound,
  LifeBuoy,
  Lock,
  LogIn,
  Mail,
  MailCheck,
  RotateCw,
  ShieldCheck,
  Sprout,
  UserCheck,
  UserPlus,
} from 'lucide-react'
import { useGoogleLogin } from '@react-oauth/google'
import React, { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { ForgotPasswordForm } from '@/features/auth/forgot-password-form'
import { LoginBackdrop } from '@/features/auth/login-backdrop'
import { LoginMosaic } from '@/features/auth/login-mosaic'
import { Notice } from '@/components/molecules/notice'
import { Button } from '@/components/ui/button'
import { CancelButton } from '@/components/ui/action-buttons'
import { Checkbox } from '@/components/ui/checkbox'
import { InfoTip } from '@/components/ui/info-tip'
import { Input } from '@/components/ui/input'
import { PhoneInput } from '@/components/ui/phone-input'
import { TextAction } from '@/components/ui/text-action'
import { DocumentField } from '@/components/shared/document-field'
import { AUTH_INPUT_CLASS, PasswordToggle, PwRule } from '@/features/auth/password-parts'
import { useAuth } from '@/context/auth-context'
import {
  AuthError,
  activateLicenseWithToken,
  setReferralCodeWithToken,
  confirmEmail,
  loginUser,
  registerUser,
  SESSION_ENDED_KEY,
} from '@/services/auth'
import { isStrongPassword, passwordChecks, PASSWORD_PLACEHOLDER } from '@/lib/password'
import { apiErrorMessage } from '@/lib/apiError'
import { isValidEmail, normalizeEmail } from '@/lib/email'
import { documentError } from '@/lib/document'
import { clearLocalData, foreignPendingCount, ownerFromToken } from '@/lib/localData'
import { DialogCard } from '@/components/molecules/dialog-card'
import type { DocumentType } from '@/lib/document'
import { phoneError } from '@/lib/phone'
import {
  filteredInput,
  filterAddressText,
  filterCompanyText,
  filterJobTitle,
  filterNit,
  filterPersonName,
} from '@/lib/textRules'

// ────────────────────────────────────────────────────────────────────

function GoogleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3c-1.6 4.6-6 8-11.3 8-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34.5 6.5 29.6 4.5 24 4.5 13.2 4.5 4.5 13.2 4.5 24S13.2 43.5 24 43.5 43.5 34.8 43.5 24c0-1.2-.1-2.4-.3-3.5z"
      />
      <path
        fill="#FF3D00"
        d="M6.3 14.7l6.6 4.8C14.7 16 19 12.5 24 12.5c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34.5 6.5 29.6 4.5 24 4.5 16.3 4.5 9.7 8.6 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 43.5c5.5 0 10.4-2 14-5.4l-6.5-5.5c-2 1.4-4.5 2.4-7.5 2.4-5.3 0-9.7-3.4-11.3-8l-6.6 5C9.5 39.3 16.2 43.5 24 43.5z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.3-2.3 4.2-4.3 5.6l6.5 5.5C42 35.2 43.5 30 43.5 24c0-1.2-.1-2.4-.3-3.5z"
      />
    </svg>
  )
}

const TERMS_LINK = 'font-semibold text-primary underline-offset-2 hover:underline'

const TermsLabel = () => (
  <>
    Acepto los{' '}
    <a
      target="_blank"
      href="https://terracoreapp.co/terminos/"
      className={TERMS_LINK}
      onClick={(e) => e.stopPropagation()}
    >
      Términos
    </a>{' '}
    y la{' '}
    <a
      target="_blank"
      href="https://terracoreapp.co/privacidad/"
      className={TERMS_LINK}
      onClick={(e) => e.stopPropagation()}
    >
      Política de privacidad
    </a>
  </>
)

function ErrorBanner({ message }: { message: string }) {
  return (
    <Notice tone="error" icon={<AlertCircle size={16} className="shrink-0" />} className="mb-3.5">
      {message}
    </Notice>
  )
}

function InactiveAccountBanner() {
  return (
    <Notice tone="warning" icon={<AlertCircle size={16} className="shrink-0" />} className="mb-3.5">
      Tu usuario ha sido <strong>desactivado</strong>. Contacta al administrador de tu organización
      para que lo reactive.
    </Notice>
  )
}

function SuccessBanner({ message }: { message: string }) {
  return (
    <Notice
      tone="success"
      icon={<CheckCircle2 size={16} className="shrink-0" />}
      className="mb-3.5"
    >
      {message}
    </Notice>
  )
}

function AuthField({
  label,
  children,
  required = true,
  tip,
}: {
  label: string
  children: React.ReactNode
  required?: boolean
  /** Short explanation shown by a help icon next to the label. */
  tip?: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1">
        <label className="text-sm font-semibold text-foreground">
          {label}
          {required && (
            <span aria-hidden="true" className="text-accent ml-0.5">
              *
            </span>
          )}
        </label>
        {tip && <InfoTip label={label}>{tip}</InfoTip>}
      </div>
      {children}
    </div>
  )
}

const LICENSE_TIP =
  'Es el código que compraste. Al activarlo, tu plan empieza de inmediato y reemplaza la prueba gratuita. Si no tienes uno, déjalo vacío y empiezas con la prueba.'
const REFERRAL_TIP =
  'Es el código de la persona que te recomendó TerraCore. Es opcional: sirve para que ella reciba su reconocimiento y no cambia tu precio. Solo se puede registrar una vez.'

/** The scopes asked to Google. The phone one is optional for the person: the login works without it. */
const GOOGLE_SCOPE = 'openid email profile https://www.googleapis.com/auth/user.phonenumbers.read'

type GoogleProfile = {
  name?: string | null
  given_name?: string | null
  family_name?: string | null
  phone?: string | null
}

// The support channel the landing already has: the WhatsApp in its footer, the
// number behind `WHATSAPP_NUMBER` in terracore-page (`src/utils/constants.ts`).
// The landing has no /soporte/ page to point at.
const SUPPORT_URL = 'https://www.terracoreapp.co/soporte/'

const AUTH_SUBMIT = 'mt-1 rounded-[10px] max-md:min-h-[52px] max-md:rounded-[14px] max-md:text-md'

/** Two buttons side by side (Volver / Empezar): same height and radius, no extra top margin. */
const AUTH_ROW_BUTTON = 'rounded-[10px] max-md:min-h-[52px] max-md:rounded-[14px] max-md:text-md'

const AUTH_LINK_BUTTON =
  'inline-flex h-[46px] items-center justify-center gap-2 rounded-[10px] bg-primary px-5 text-base font-semibold text-white transition-colors hover:bg-primary-hover max-md:min-h-[52px] max-md:rounded-[14px] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring'

function FieldError({ msg }: { msg: string | undefined }) {
  if (!msg) return null
  return <p className="text-xs font-medium text-destructive-900 mt-0.5">{msg}</p>
}

const filterNitStr = filterNit

/** Under a required text field: the rule while typing, the message once it was left empty. */
function RequiredHint({
  value,
  touched,
  emptyMessage,
  rule,
}: {
  value: string
  touched?: boolean
  emptyMessage: string
  rule: { ok: boolean; label: string }
}) {
  if (value.length === 0) return touched ? <FieldError msg={emptyMessage} /> : null
  return (
    <div className="mt-1.5 flex flex-col gap-1">
      <PwRule ok={rule.ok} label={rule.label} />
    </div>
  )
}

/** Length rule of the phone's country, shown once there are digits. */
function PhoneHint({ value }: { value: string }) {
  const error = value ? phoneError(value) : null
  if (!value) return null
  return (
    <div className="mt-1.5 flex flex-col gap-1">
      <PwRule ok={error === null} label={error ?? 'Teléfono válido'} />
    </div>
  )
}

/** Format rule of the identity document, shown once there is a number. */
function DocumentHint({ type, number }: { type: DocumentType | ''; number: string }) {
  if (!number) return null
  const error = documentError(type, number)
  return (
    <div className="mt-1.5 flex flex-col gap-1">
      <PwRule ok={error === null} label={error ?? 'Documento válido'} />
    </div>
  )
}

function SsoDivider() {
  return (
    <div className="flex items-center gap-3.5 my-5">
      <span className="flex-1 h-px bg-border" />
      <span className="text-2xs font-semibold tracking-[0.12em] uppercase text-muted-foreground">
        o continúa con
      </span>
      <span className="flex-1 h-px bg-border" />
    </div>
  )
}

function SsoButtons({
  onGoogleClick,
  disabled = false,
}: {
  onGoogleClick: () => void
  disabled?: boolean
}) {
  return (
    <Button
      variant="outline"
      size="lg"
      fullWidth
      className="rounded-[10px]"
      iconLeft={<GoogleIcon />}
      onClick={onGoogleClick}
      disabled={disabled}
    >
      Google
    </Button>
  )
}

export function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()

  const [tab, setTab] = useState<'login' | 'signup'>('login')

  // Login
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loginLoading, setLoginLoading] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)
  const [loginSuccess, setLoginSuccess] = useState<string | null>(() => {
    const flag = sessionStorage.getItem('resetSuccess')
    if (flag) {
      sessionStorage.removeItem('resetSuccess')
      return 'Contraseña actualizada. Inicia sesión para continuar.'
    }
    return null
  })
  const [sessionEnded, setSessionEnded] = useState(() => {
    const flag = sessionStorage.getItem(SESSION_ENDED_KEY)
    if (flag) sessionStorage.removeItem(SESSION_ENDED_KEY)
    return !!flag
  })

  // Signup
  const [signupStep, setSignupStep] = useState<1 | 2 | 3>(1)
  const [stepDir, setStepDir] = useState<'forward' | 'back'>('forward')
  const [fullName, setFullName] = useState('')
  const [signupEmail, setSignupEmail] = useState('')
  const [signupPassword, setSignupPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [signupShowPassword, setSignupShowPassword] = useState(false)
  const [signupAcceptTerms, setSignupAcceptTerms] = useState(false)
  const [licenseCode, setLicenseCode] = useState('')
  const [referralCode, setReferralCode] = useState('')
  const [phone, setPhone] = useState('')
  const [position, setPosition] = useState('')
  const [documento, setDocumento] = useState('')
  const [documentoTipo, setDocumentoTipo] = useState<DocumentType | ''>('')
  // Fields the user already left: a required one that is still empty then says so.
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const touch = (key: string) => setTouched((t) => (t[key] ? t : { ...t, [key]: true }))
  // empresa (step 3)
  const [nit, setNit] = useState('')
  const [nombreLegal, setNombreLegal] = useState('')
  const [company_direction, setCompanyDirection] = useState('')
  const [signupLoading, setSignupLoading] = useState(false)
  const [signupError, setSignupError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [nitError, setNitError] = useState<string | null>(null)

  // Email confirmation
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false)
  const [confirmationEmail, setConfirmationEmail] = useState('')
  const [confirmCode, setConfirmCode] = useState('')
  const [confirmLoading, setConfirmLoading] = useState(false)
  const [confirmError, setConfirmError] = useState<string | null>(null)
  const [resending, setResending] = useState(false)
  const [resendError, setResendError] = useState<string | null>(null)
  const [resendSuccess, setResendSuccess] = useState<string | null>(null)
  const [countdown, setCountdown] = useState(0)
  // The code screen was opened from the login (an account never confirmed): back returns there.
  const [confirmFromLogin, setConfirmFromLogin] = useState(false)

  // Forgot password
  const [forgotPassword, setForgotPassword] = useState(false)

  // Google onboarding
  const [pendingAccess, setPendingAccess] = useState('')
  const [pendingRefresh, setPendingRefresh] = useState('')
  const [googleOnboarding, setGoogleOnboarding] = useState(false)
  const [onboardingStep, setOnboardingStep] = useState<1 | 2>(1)
  const [onboardingStepDir, setOnboardingStepDir] = useState<'forward' | 'back'>('forward')
  const [onboardingName, setOnboardingName] = useState('')
  const [onboardingPhone, setOnboardingPhone] = useState('')
  const [onboardingCargo, setOnboardingCargo] = useState('')
  const [onboardingDoc, setOnboardingDoc] = useState('')
  const [onboardingDocTipo, setOnboardingDocTipo] = useState<DocumentType | ''>('')
  const [onboardingNombreLegal, setOnboardingNombreLegal] = useState('')
  const [onboardingNit, setOnboardingNit] = useState('')
  const [onboardingCompanyDir, setOnboardingCompanyDir] = useState('')
  const [onboardingLicense, setOnboardingLicense] = useState('')
  const [onboardingReferral, setOnboardingReferral] = useState('')
  // What each code endpoint already accepted, and whether a submit is running.
  // A retry after one of the codes failed must not repeat the call that
  // succeeded: a license is single use and the referral code is set-once, so
  // the second call would be refused and block the user on a step that is done.
  const onboardingApplied = useRef<{ license: string | null; referral: string | null }>({
    license: null,
    referral: null,
  })
  const onboardingInFlight = useRef(false)
  const [onboardingLoading, setOnboardingLoading] = useState(false)
  const [onboardingError, setOnboardingError] = useState<string | null>(null)

  // Duplicate document view
  const [duplicateAccount, setDuplicateAccount] = useState(false)
  const [duplicateDoc, setDuplicateDoc] = useState('')
  const [duplicateEmpresa, setDuplicateEmpresa] = useState('')

  const [loginTouched, setLoginTouched] = useState({ email: false, password: false })
  const [googleLoading, setGoogleLoading] = useState(false)

  // Signing in as a different account than the one this device last synced for wipes the
  // local database, unsynced changes included: ask first. Cancelling leaves the tokens unsaved.
  const [foreignPending, setForeignPending] = useState<{
    count: number
    proceed: () => void
  } | null>(null)
  const signIn = async (access: string, refresh: string, mustChangePw?: boolean) => {
    const go = () => {
      if (mustChangePw === undefined) login(access, refresh)
      else login(access, refresh, mustChangePw)
      navigate(mustChangePw ? '/cambiar-clave' : '/panel')
    }
    const count = await foreignPendingCount(ownerFromToken(access)).catch(() => 0)
    if (count === 0) return go()
    setForeignPending({
      count,
      proceed: () => {
        void (async () => {
          try {
            await clearLocalData()
          } catch (err) {
            console.error('[TerraCore] could not clear the previous account data:', err)
          }
          setForeignPending(null)
          go()
        })()
      },
    })
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoginTouched({ email: true, password: true })
    setLoginError(null)
    setLoginSuccess(null)
    setSessionEnded(false)
    if (!email.trim() || !isValidEmail(email) || !password.trim()) return
    setLoginLoading(true)
    try {
      const { access, refresh, must_change_password } = await loginUser(email, password)
      await signIn(access, refresh, must_change_password)
    } catch (err) {
      setLoginError(err instanceof AuthError ? err.message : 'Error inesperado. Intenta de nuevo.')
    } finally {
      setLoginLoading(false)
    }
  }

  // Login answers every failure the same way (no probing of emails), so an account that was
  // never confirmed looks like a wrong password. This is the way back to the code screen.
  const openConfirmFromLogin = () => {
    setConfirmationEmail(email.trim())
    setConfirmCode('')
    setConfirmError(null)
    setResendError(null)
    setResendSuccess(null)
    setConfirmFromLogin(true)
    setAwaitingConfirmation(true)
  }

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault()
    setSignupError(null)
    setFieldErrors({})
    if (!step3Valid || !signupAcceptTerms) {
      if (!signupAcceptTerms)
        setSignupError('Debes aceptar los Términos y la Política de privacidad.')
      return
    }
    setSignupLoading(true)
    try {
      await registerUser(
        fullName,
        signupEmail,
        signupPassword,
        nombreLegal,
        licenseCode,
        phone,
        position,
        documento,
        company_direction,
        nit,
        nombreLegal,
        referralCode,
        documentoTipo,
      )
      setConfirmationEmail(signupEmail)
      setConfirmFromLogin(false)
      setAwaitingConfirmation(true)
    } catch (err) {
      if (err instanceof AuthError && err.fields) {
        setFieldErrors(err.fields)
        const fieldNames = Object.keys(err.fields).join(', ')
        setSignupError(`Corrige los errores en los campos: ${fieldNames}`)
      } else {
        setSignupError(
          err instanceof AuthError ? err.message : 'Error inesperado. Intenta de nuevo.',
        )
      }
    } finally {
      setSignupLoading(false)
    }
  }

  const handleConfirmEmail = async (e: React.FormEvent) => {
    e.preventDefault()
    setConfirmError(null)
    setConfirmLoading(true)
    try {
      await confirmEmail(confirmationEmail, confirmCode)
      setAwaitingConfirmation(false)
      setConfirmFromLogin(false)
      setConfirmCode('')
      setConfirmationEmail('')
      setTab('login')
      setLoginSuccess('¡Cuenta activada! Inicia sesión para continuar.')
    } catch (err) {
      setConfirmError(
        err instanceof AuthError ? err.message : 'Error inesperado. Intenta de nuevo.',
      )
    } finally {
      setConfirmLoading(false)
    }
  }

  useEffect(() => {
    if (countdown <= 0) return
    const id = setTimeout(() => setCountdown((c) => c - 1), 1000)
    return () => clearTimeout(id)
  }, [countdown])

  const handleResend = async () => {
    setResendError(null)
    setResendSuccess(null)
    setResending(true)
    try {
      const res = await fetch('/api/v1/auth/resend-confirmation/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: normalizeEmail(confirmationEmail) }),
      })
      if (!res.ok) {
        const d = await res.json().catch(() => ({}))
        throw new Error(d.detail || 'Error al reenviar el código.')
      }
      setResendSuccess('Código reenviado a tu correo.')
      setCountdown(60)
    } catch (err) {
      setResendError(err instanceof Error ? err.message : 'Error inesperado.')
    } finally {
      setResending(false)
    }
  }

  const handleGoogleLogin = useGoogleLogin({
    scope: GOOGLE_SCOPE,
    onSuccess: async (tokenResponse) => {
      setGoogleLoading(true)
      try {
        const res = await fetch('/api/v1/auth/google/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ access_token: tokenResponse.access_token }),
        })
        // A 5xx from the proxy has no JSON body: that is a server error, not a
        // connection one, so it must not fall into the catch below.
        const data = await res.json().catch(() => null)
        if (!res.ok) {
          // Every Google failure comes back as a field error under access_token,
          // whose detail is only the generic "check the fields" summary.
          setLoginError(
            apiErrorMessage(data) ??
              (res.status >= 500
                ? 'Error del servidor. Intenta más tarde.'
                : 'Error al autenticar con Google.'),
          )
          return
        }
        if (data.is_new_user) {
          setPendingAccess(data.access)
          setPendingRefresh(data.refresh)
          // What Google knows about the person fills the form; all of it stays editable. The
          // phone is null when Google has none or the person did not share it.
          const profile: GoogleProfile = data.profile ?? {}
          const fromGoogle =
            profile.name || [profile.given_name, profile.family_name].filter(Boolean).join(' ')
          setOnboardingName(filterPersonName(fromGoogle ?? '').trim())
          setOnboardingPhone(typeof profile.phone === 'string' ? profile.phone : '')
          setOnboardingStep(1)
          setGoogleOnboarding(true)
        } else {
          await signIn(data.access, data.refresh)
        }
      } catch {
        setLoginError('Error de conexión con Google.')
      } finally {
        setGoogleLoading(false)
      }
    },
    // Closing the window or refusing everything. Refusing only the phone is not an error: Google
    // still hands over the token with the scopes that were granted, and the backend leaves the
    // phone empty.
    onError: () => {
      setLoginError('Google canceló la autenticación.')
      setGoogleLoading(false)
    },
    onNonOAuthError: () => {
      setGoogleLoading(false)
    },
  })

  const handleOnboardingSubmit = async () => {
    if (onboardingInFlight.current) return
    onboardingInFlight.current = true
    setOnboardingError(null)
    setOnboardingLoading(true)
    try {
      const body: Record<string, string> = {
        farm_name: onboardingNombreLegal.trim(),
        nombre_legal: onboardingNombreLegal.trim(),
        nit: onboardingNit.trim(),
        phone: onboardingPhone,
        position: onboardingCargo.trim(),
        documento: onboardingDoc,
        documento_tipo: onboardingDocTipo,
        company_direction: onboardingCompanyDir.trim(),
        full_name: onboardingName.trim(),
      }
      const res = await fetch('/api/v1/auth/users/me/', {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${pendingAccess}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      })
      if (!res.ok) {
        const d = await res.json().catch(() => null)
        setOnboardingError(apiErrorMessage(d) ?? 'Error al guardar los datos.')
        return
      }
      // PATCH /me/ ignores license_code: the license is redeemed on its own
      // endpoint. The profile is saved first, and saving it again is harmless,
      // so a mistyped code can be fixed (or cleared) and submitted again.
      const code = onboardingLicense.trim().toUpperCase()
      if (code && onboardingApplied.current.license !== code) {
        try {
          await activateLicenseWithToken(pendingAccess, code)
          onboardingApplied.current.license = code
        } catch (err) {
          const reason = err instanceof AuthError ? err.message : 'Error inesperado.'
          setOnboardingError(
            `Guardamos tus datos, pero no pudimos activar la licencia: ${reason} ` +
              'Corrige el código o déjalo vacío para continuar.',
          )
          return
        }
      }
      // Same pattern for the referral code: its own endpoint, after the profile.
      const referral = onboardingReferral.trim().toUpperCase()
      if (referral && onboardingApplied.current.referral !== referral) {
        try {
          await setReferralCodeWithToken(pendingAccess, referral)
          onboardingApplied.current.referral = referral
        } catch (err) {
          const reason = err instanceof AuthError ? err.message : 'Error inesperado.'
          setOnboardingError(
            `Guardamos tus datos, pero no pudimos guardar el código de referido: ${reason} ` +
              'Corrige el código o déjalo vacío para continuar.',
          )
          return
        }
      }
      await signIn(pendingAccess, pendingRefresh)
    } catch {
      setOnboardingError('Error de conexión. Intenta de nuevo.')
    } finally {
      onboardingInFlight.current = false
      setOnboardingLoading(false)
    }
  }

  const onboardingStep1Valid =
    onboardingName.trim().length >= 2 &&
    phoneError(onboardingPhone, true) === null &&
    onboardingCargo.trim().length >= 2 &&
    documentError(onboardingDocTipo, onboardingDoc, true) === null

  const isValidOnboardingNit = (v: string) => /^[\d-]{8,12}$/.test(v.trim())

  const onboardingStep2Valid =
    onboardingNombreLegal.trim().length >= 2 &&
    isValidOnboardingNit(onboardingNit) &&
    onboardingCompanyDir.trim().length >= 5

  const isPasswordValid = isStrongPassword(signupPassword)

  const passwordsMatch = signupPassword === confirmPassword && confirmPassword.length > 0

  const step1Valid =
    fullName.trim().length >= 2 && isValidEmail(signupEmail) && isPasswordValid && passwordsMatch

  const step2Valid =
    phoneError(phone, true) === null &&
    position.trim().length >= 2 &&
    documentError(documentoTipo, documento, true) === null

  const isValidNit = (v: string) => /^[\d-]{8,12}$/.test(v.trim())

  const step3Valid =
    isValidNit(nit) && nombreLegal.trim().length >= 2 && company_direction.trim().length >= 5

  const loginErrors = {
    email: !email.trim()
      ? 'El correo es requerido.'
      : !isValidEmail(email)
        ? 'Correo electrónico no válido.'
        : undefined,
    password: !password.trim() ? 'La contraseña es requerida.' : undefined,
  }

  return (
    <div className="min-h-screen flex flex-col bg-[radial-gradient(140%_70%_at_10%_60%,var(--color-primary)_0%,var(--color-sidebar)_70%)] lg:grid lg:grid-cols-[1.1fr_1fr] lg:bg-none">
      <LoginMosaic />

      {/* ── Brand header: mobile only, the mosaic replaces it on desktop ── */}
      <section className="relative flex flex-col justify-between gap-12 overflow-hidden px-6 pt-8 pb-7 text-white lg:hidden">
        <header className="relative flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-[11px] bg-white">
            <img src="/logo.png" alt="TerraCore" className="size-[30px]" />
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-lg font-bold tracking-[-0.01em]">TerraCore</span>
            <span className="text-2xs font-semibold uppercase tracking-[0.12em] text-accent-400">
              Campo inteligente
            </span>
          </div>
        </header>

        <h1 className="relative -mt-8 max-w-[520px] text-balance text-[32px] font-bold leading-[1.08] tracking-[-0.03em]">
          Gestión inteligente para tu finca.
        </h1>
      </section>

      {/* ── Form panel: floating glass card over the animated green backdrop ── */}
      <section className="relative isolate flex flex-1 flex-col overflow-hidden px-4 py-7 sm:px-6 lg:px-8 lg:py-12">
        <LoginBackdrop />
        {foreignPending && (
          <DialogCard
            icon="triangle-alert"
            tone="warning"
            title="Hay cambios sin sincronizar de otra cuenta"
            description={`Este dispositivo guarda ${foreignPending.count} ${
              foreignPending.count === 1 ? 'cambio' : 'cambios'
            } de otra cuenta que aún no llegaron al servidor. Si entras con esta cuenta se descartarán. Para conservarlos, cancela y entra con la cuenta anterior para que se sincronicen.`}
            ariaLabel="Cambios sin sincronizar de otra cuenta"
            footer={
              <>
                <CancelButton onClick={() => setForeignPending(null)} />
                <Button variant="danger" onClick={foreignPending.proceed}>
                  Descartar y entrar
                </Button>
              </>
            }
          />
        )}
        <div className="relative flex flex-1 items-center justify-center">
          <div className="relative w-full max-w-[468px]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-8 rounded-[48px] bg-[radial-gradient(closest-side,rgba(217,119,6,0.35),transparent)] blur-2xl"
            />
            <div className="relative rounded-[28px] bg-[linear-gradient(140deg,rgba(255,255,255,0.75),rgba(217,119,6,0.6)_40%,rgba(255,255,255,0.12)_70%,rgba(255,255,255,0.5))] p-px shadow-[0_30px_80px_-20px_rgba(0,0,0,0.6)]">
              <div className="relative overflow-hidden rounded-[27px] bg-background/90 p-6 text-foreground backdrop-blur-2xl sm:p-9">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-[linear-gradient(90deg,var(--color-primary),var(--color-accent),var(--color-primary))]"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-28 left-1/2 size-64 -translate-x-1/2 rounded-full bg-accent/15 blur-3xl"
                />
                <div className="relative">
                  {awaitingConfirmation ? (
                    <div key="confirm" className="animate-tc-fade-up">
                      <div className="mb-6 text-center">
                        <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-xl bg-primary-50 text-primary">
                          <MailCheck size={22} />
                        </div>
                        <h2 className="text-2xl font-bold text-foreground leading-snug mb-1">
                          Confirma tu correo
                        </h2>
                        <p className="text-sm text-muted-foreground">
                          Ingresa el código que enviamos a{' '}
                          <span className="font-semibold text-foreground">{confirmationEmail}</span>
                        </p>
                      </div>
                      <form onSubmit={handleConfirmEmail} className="space-y-4" noValidate>
                        {confirmError && <ErrorBanner message={confirmError} />}
                        <AuthField label="Código de confirmación">
                          <Input
                            type="text"
                            inputMode="numeric"
                            placeholder="000000"
                            maxLength={6}
                            value={confirmCode}
                            onChange={(e) =>
                              setConfirmCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                            }
                            autoComplete="one-time-code"
                            className={AUTH_INPUT_CLASS}
                          />
                        </AuthField>
                        <Button
                          type="submit"
                          variant="primary"
                          size="lg"
                          fullWidth
                          loading={confirmLoading}
                          disabled={confirmCode.length !== 6}
                          iconLeft={<Check size={16} />}
                          className={AUTH_SUBMIT}
                        >
                          Confirmar
                        </Button>
                      </form>

                      {resendSuccess && <SuccessBanner message={resendSuccess} />}
                      {resendError && <ErrorBanner message={resendError} />}

                      <div className="mt-4 flex flex-wrap items-center justify-center gap-x-2 text-sm">
                        {countdown > 0 ? (
                          <span className="text-muted-foreground">Reenviar en {countdown}s</span>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={resending}
                            onClick={handleResend}
                            iconLeft={<RotateCw size={14} />}
                          >
                            {resending ? 'Enviando…' : '¿No recibiste el código? Reenviar'}
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          iconLeft={<ArrowLeft size={14} />}
                          onClick={() => {
                            if (confirmFromLogin) setTab('login')
                            setConfirmFromLogin(false)
                            setAwaitingConfirmation(false)
                            setConfirmCode('')
                            setConfirmError(null)
                            setResendError(null)
                            setResendSuccess(null)
                            setCountdown(0)
                          }}
                        >
                          {confirmFromLogin ? 'Volver al inicio de sesión' : 'Volver al registro'}
                        </Button>
                      </div>
                    </div>
                  ) : forgotPassword ? (
                    <ForgotPasswordForm onBack={() => setForgotPassword(false)} />
                  ) : googleOnboarding ? (
                    <div className="animate-tc-fade-up">
                      <div className="mb-5">
                        <h2 className="text-[28px] font-bold leading-tight tracking-[-0.02em] text-foreground mb-1 max-md:text-[22px]">
                          Completa tu perfil
                        </h2>
                        <p className="text-md text-muted-foreground">
                          {onboardingStep === 1
                            ? 'Paso 1 de 2: Datos personales'
                            : 'Paso 2 de 2: Datos de empresa / finca'}
                        </p>
                      </div>

                      {onboardingError && <ErrorBanner message={onboardingError} />}

                      <div
                        key={onboardingStep}
                        className={
                          onboardingStepDir === 'forward'
                            ? 'animate-tc-slide-in-right'
                            : 'animate-tc-slide-in-left'
                        }
                      >
                        {onboardingStep === 1 ? (
                          <div className="space-y-3.5">
                            <AuthField label="Nombre completo">
                              <Input
                                placeholder="Nombre completo"
                                value={onboardingName}
                                {...filteredInput(filterPersonName, setOnboardingName)}
                                onBlur={() => touch('onboardingName')}
                                autoComplete="name"
                                invalid={touched.onboardingName && onboardingName.trim().length < 2}
                                className={AUTH_INPUT_CLASS}
                              />
                              <RequiredHint
                                value={onboardingName}
                                touched={touched.onboardingName}
                                emptyMessage="Escribe tu nombre completo."
                                rule={{
                                  ok: onboardingName.trim().length >= 2,
                                  label: 'Al menos 2 caracteres',
                                }}
                              />
                            </AuthField>

                            <AuthField label="Teléfono">
                              <PhoneInput
                                value={onboardingPhone}
                                onChange={setOnboardingPhone}
                                className={AUTH_INPUT_CLASS}
                              />
                              <PhoneHint value={onboardingPhone} />
                            </AuthField>

                            <AuthField label="Documento de identidad">
                              <DocumentField
                                type={onboardingDocTipo}
                                number={onboardingDoc}
                                onType={setOnboardingDocTipo}
                                onNumber={setOnboardingDoc}
                                className={AUTH_INPUT_CLASS}
                              />
                              <DocumentHint type={onboardingDocTipo} number={onboardingDoc} />
                            </AuthField>

                            <AuthField label="Cargo">
                              <Input
                                placeholder="Ej. Capataz, Veterinario"
                                value={onboardingCargo}
                                {...filteredInput(filterJobTitle, setOnboardingCargo)}
                                className={AUTH_INPUT_CLASS}
                              />
                              {onboardingCargo.length > 0 && (
                                <div className="mt-1.5 flex flex-col gap-1">
                                  <PwRule
                                    ok={onboardingCargo.trim().length >= 2}
                                    label="Al menos 2 caracteres"
                                  />
                                </div>
                              )}
                            </AuthField>

                            <Button
                              type="button"
                              variant="primary"
                              size="lg"
                              fullWidth
                              iconLeft={<ArrowRight size={16} />}
                              disabled={!onboardingStep1Valid}
                              onClick={() => {
                                setOnboardingStepDir('forward')
                                setOnboardingStep(2)
                              }}
                              className={AUTH_SUBMIT}
                            >
                              Continuar
                            </Button>
                          </div>
                        ) : (
                          <div className="space-y-3.5">
                            <AuthField label="Nombre legal de la empresa / finca">
                              <Input
                                placeholder="Hacienda La Esperanza S.A.S."
                                value={onboardingNombreLegal}
                                {...filteredInput(filterCompanyText, setOnboardingNombreLegal)}
                                className={AUTH_INPUT_CLASS}
                              />
                              {onboardingNombreLegal.length > 0 && (
                                <div className="mt-1.5 flex flex-col gap-1">
                                  <PwRule
                                    ok={onboardingNombreLegal.trim().length >= 2}
                                    label="Al menos 2 caracteres"
                                  />
                                </div>
                              )}
                            </AuthField>

                            <AuthField label="NIT">
                              <Input
                                placeholder="900123456-7"
                                value={onboardingNit}
                                onChange={(e) => setOnboardingNit(filterNitStr(e.target.value))}
                                className={AUTH_INPUT_CLASS}
                              />
                              {onboardingNit.length > 0 && (
                                <div className="mt-1.5 flex flex-col gap-1">
                                  <PwRule
                                    ok={onboardingNit.replace('-', '').length >= 8}
                                    label="Al menos 8 dígitos"
                                  />
                                  <PwRule
                                    ok={onboardingNit.replace('-', '').length <= 12}
                                    label="Máximo 12 dígitos"
                                  />
                                </div>
                              )}
                            </AuthField>

                            <AuthField label="Dirección">
                              <Input
                                placeholder="Calle, ciudad"
                                value={onboardingCompanyDir}
                                {...filteredInput(filterAddressText, setOnboardingCompanyDir)}
                                className={AUTH_INPUT_CLASS}
                              />
                              {onboardingCompanyDir.length > 0 && (
                                <div className="mt-1.5 flex flex-col gap-1">
                                  <PwRule
                                    ok={onboardingCompanyDir.trim().length >= 5}
                                    label="Al menos 5 caracteres"
                                  />
                                </div>
                              )}
                            </AuthField>

                            <AuthField
                              label="Código de licencia"
                              required={false}
                              tip={LICENSE_TIP}
                            >
                              <Input
                                placeholder="Opcional"
                                value={onboardingLicense}
                                onChange={(e) => setOnboardingLicense(e.target.value.toUpperCase())}
                                className={AUTH_INPUT_CLASS}
                              />
                            </AuthField>

                            <AuthField
                              label="Código de referido (opcional)"
                              required={false}
                              tip={REFERRAL_TIP}
                            >
                              <Input
                                type="text"
                                placeholder="Ej: DANI"
                                value={onboardingReferral}
                                onChange={(e) =>
                                  setOnboardingReferral(e.target.value.toUpperCase())
                                }
                                className={AUTH_INPUT_CLASS}
                              />
                            </AuthField>

                            <div className="flex gap-3 mt-1">
                              <Button
                                type="button"
                                variant="outline"
                                size="lg"
                                fullWidth
                                iconLeft={<ArrowLeft size={16} />}
                                className={AUTH_ROW_BUTTON}
                                onClick={() => {
                                  setOnboardingStepDir('back')
                                  setOnboardingStep(1)
                                }}
                              >
                                Volver
                              </Button>
                              <Button
                                type="button"
                                variant="primary"
                                size="lg"
                                fullWidth
                                iconLeft={<Sprout size={16} />}
                                loading={onboardingLoading}
                                disabled={!onboardingStep2Valid || onboardingLoading}
                                className={AUTH_ROW_BUTTON}
                                onClick={handleOnboardingSubmit}
                              >
                                Empezar
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : duplicateAccount ? (
                    <div key="duplicate" className="animate-tc-fade-up">
                      <div className="mb-6 text-center">
                        <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-xl bg-primary-50 text-primary">
                          <UserCheck size={22} />
                        </div>
                        <h2 className="text-2xl font-bold text-foreground leading-snug mb-1">
                          Ya tienes una cuenta
                        </h2>
                        <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
                          El número de identificación{' '}
                          <span className="font-semibold text-foreground">{duplicateDoc}</span> ya
                          está asociado a{' '}
                          <span className="font-semibold text-foreground">{duplicateEmpresa}</span>.
                        </p>
                        <p className="text-sm text-muted-foreground mt-3 leading-relaxed max-w-[360px] mx-auto">
                          Si quieres crear otra cuenta para otra empresa, contáctanos en{' '}
                          <a
                            href="mailto:contact@luminaw.co"
                            className="font-semibold text-accent hover:text-accent-hover transition-colors"
                          >
                            contact@luminaw.co
                          </a>{' '}
                          para evaluar tu caso.
                        </p>
                      </div>

                      <div className="flex flex-col gap-2.5 mt-6">
                        <a href="mailto:contact@luminaw.co" className={AUTH_LINK_BUTTON}>
                          <Mail size={16} />
                          Contáctanos
                        </a>
                        <Button
                          variant="outline"
                          size="lg"
                          fullWidth
                          iconLeft={<LogIn size={16} />}
                          className="rounded-[10px]"
                          onClick={() => {
                            setDuplicateAccount(false)
                            setDuplicateDoc('')
                            setDuplicateEmpresa('')
                            setTab('login')
                          }}
                        >
                          Volver al inicio de sesión
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="mb-5 flex flex-col gap-1.5">
                        <h1 className="text-[28px] font-bold tracking-[-0.02em] text-foreground max-md:text-[22px]">
                          {tab === 'login' ? 'Bienvenido de vuelta' : 'Crea tu cuenta'}
                        </h1>
                        <p className="text-md text-muted-foreground">
                          {tab === 'login'
                            ? 'Ingresa tus credenciales para continuar.'
                            : 'Completa tus datos para comenzar con TerraCore.'}
                        </p>
                      </div>

                      {/* Tab content */}
                      <div key={tab} className="animate-tc-fade-up">
                        {tab === 'login' ? (
                          <>
                            {loginSuccess && <SuccessBanner message={loginSuccess} />}
                            {sessionEnded && (
                              <Notice
                                tone="warning"
                                icon={<AlertCircle size={16} className="shrink-0" />}
                                className="mb-3.5"
                              >
                                Tu sesión terminó y debes iniciar sesión de nuevo. Si no puedes
                                entrar, pide a la persona administradora de tu cuenta que revise tu
                                usuario.
                              </Notice>
                            )}
                            {loginError === 'ACCOUNT_INACTIVE' ? (
                              <InactiveAccountBanner />
                            ) : (
                              loginError && <ErrorBanner message={loginError} />
                            )}

                            <form onSubmit={handleLogin} className="space-y-3.5" noValidate>
                              <AuthField label="Correo electrónico">
                                <Input
                                  type="email"
                                  placeholder="tu@finca.com"
                                  value={email}
                                  onChange={(e) => setEmail(e.target.value)}
                                  onBlur={() => setLoginTouched((t) => ({ ...t, email: true }))}
                                  autoComplete="email"
                                  iconLeft={<Mail size={16} />}
                                  className={AUTH_INPUT_CLASS}
                                />
                                <FieldError
                                  msg={loginTouched.email ? loginErrors.email : undefined}
                                />
                              </AuthField>

                              <AuthField label="Contraseña">
                                <Input
                                  type={showPassword ? 'text' : 'password'}
                                  placeholder="Mínimo 10 caracteres"
                                  value={password}
                                  onChange={(e) => setPassword(e.target.value)}
                                  onBlur={() => setLoginTouched((t) => ({ ...t, password: true }))}
                                  autoComplete="current-password"
                                  iconLeft={<Lock size={16} />}
                                  className={AUTH_INPUT_CLASS}
                                  iconRight={
                                    <PasswordToggle
                                      shown={showPassword}
                                      onToggle={() => setShowPassword((v) => !v)}
                                    />
                                  }
                                />
                                <FieldError
                                  msg={loginTouched.password ? loginErrors.password : undefined}
                                />
                              </AuthField>

                              <div className="flex items-center justify-end gap-4 mt-1.5 mb-5">
                                <TextAction
                                  onClick={() => setForgotPassword(true)}
                                  icon={<KeyRound size={14} />}
                                  className="shrink-0"
                                >
                                  ¿Olvidaste tu contraseña?
                                </TextAction>
                              </div>
                              {loginError && loginError !== 'ACCOUNT_INACTIVE' && (
                                <div className="-mt-3 mb-4 flex justify-end">
                                  <TextAction
                                    onClick={openConfirmFromLogin}
                                    icon={<MailCheck size={14} />}
                                    className="shrink-0"
                                  >
                                    ¿No confirmaste tu correo? Ingresa tu código
                                  </TextAction>
                                </div>
                              )}
                              <p className="text-xs text-muted-foreground -mt-1">
                                <span className="text-accent">*</span> Campos obligatorios
                              </p>

                              <Button
                                type="submit"
                                variant="primary"
                                size="lg"
                                fullWidth
                                loading={loginLoading}
                                disabled={loginLoading}
                                iconLeft={<LogIn size={16} />}
                                className={AUTH_SUBMIT}
                              >
                                Entrar a TerraCore
                              </Button>

                              <SsoDivider />
                              <SsoButtons
                                onGoogleClick={() => handleGoogleLogin()}
                                disabled={googleLoading}
                              />
                            </form>

                            <Notice
                              tone="brand"
                              icon={<Cloud size={16} className="shrink-0" />}
                              className="mt-5 max-md:hidden"
                            >
                              Tus datos quedan disponibles sin conexión en este dispositivo.
                            </Notice>

                            <p className="mt-5 flex flex-wrap items-center justify-center gap-x-1.5 text-sm text-muted-foreground">
                              ¿Primera vez en TerraCore?
                              <TextAction
                                onClick={() => setTab('signup')}
                                icon={<UserPlus size={14} />}
                              >
                                Crea tu cuenta
                              </TextAction>
                            </p>
                          </>
                        ) : (
                          <>
                            <div
                              key={signupStep}
                              className={
                                stepDir === 'forward'
                                  ? 'animate-tc-slide-in-right'
                                  : 'animate-tc-slide-in-left'
                              }
                            >
                              {signupStep === 1 ? (
                                <div className="space-y-3.5">
                                  <AuthField label="Nombre completo">
                                    <Input
                                      type="text"
                                      placeholder="María González"
                                      value={fullName}
                                      {...filteredInput(filterPersonName, setFullName)}
                                      onBlur={() => touch('fullName')}
                                      autoComplete="name"
                                      invalid={touched.fullName && fullName.trim().length < 2}
                                      className={AUTH_INPUT_CLASS}
                                    />
                                    {fieldErrors.full_name && (
                                      <FieldError msg={fieldErrors.full_name} />
                                    )}
                                    {!fieldErrors.full_name && (
                                      <RequiredHint
                                        value={fullName}
                                        touched={touched.fullName}
                                        emptyMessage="Escribe tu nombre completo."
                                        rule={{
                                          ok: fullName.trim().length >= 2,
                                          label: 'Al menos 2 caracteres',
                                        }}
                                      />
                                    )}
                                  </AuthField>

                                  <AuthField label="Correo electrónico">
                                    <Input
                                      type="email"
                                      placeholder="tu@finca.com"
                                      value={signupEmail}
                                      onChange={(e) => setSignupEmail(e.target.value)}
                                      autoComplete="email"
                                      className={AUTH_INPUT_CLASS}
                                    />
                                    {fieldErrors.email && <FieldError msg={fieldErrors.email} />}
                                    {!fieldErrors.email && signupEmail.length > 0 && (
                                      <div className="mt-1.5 flex flex-col gap-1">
                                        <PwRule
                                          ok={isValidEmail(signupEmail)}
                                          label="Correo electrónico válido"
                                        />
                                      </div>
                                    )}
                                  </AuthField>

                                  <AuthField label="Contraseña">
                                    <Input
                                      type={signupShowPassword ? 'text' : 'password'}
                                      placeholder={PASSWORD_PLACEHOLDER}
                                      value={signupPassword}
                                      onChange={(e) => setSignupPassword(e.target.value)}
                                      autoComplete="new-password"
                                      className={AUTH_INPUT_CLASS}
                                      iconRight={
                                        <PasswordToggle
                                          shown={signupShowPassword}
                                          onToggle={() => setSignupShowPassword((v) => !v)}
                                        />
                                      }
                                    />
                                    {fieldErrors.password && (
                                      <FieldError msg={fieldErrors.password} />
                                    )}
                                  </AuthField>

                                  <AuthField label="Confirmar contraseña">
                                    <Input
                                      type={signupShowPassword ? 'text' : 'password'}
                                      placeholder="Repite la contraseña"
                                      value={confirmPassword}
                                      onChange={(e) => setConfirmPassword(e.target.value)}
                                      autoComplete="new-password"
                                      className={AUTH_INPUT_CLASS}
                                      iconRight={
                                        <PasswordToggle
                                          shown={signupShowPassword}
                                          onToggle={() => setSignupShowPassword((v) => !v)}
                                        />
                                      }
                                    />
                                    {confirmPassword.length > 0 && (
                                      <div className="mt-1.5 flex flex-col gap-1">
                                        <PwRule
                                          ok={passwordsMatch}
                                          label="Las contraseñas coinciden"
                                        />
                                      </div>
                                    )}
                                  </AuthField>

                                  {signupPassword.length > 0 && (
                                    <div className="flex flex-col gap-1 px-0.5">
                                      {passwordChecks(signupPassword).map(({ rule, ok }) => (
                                        <PwRule key={rule.key} ok={ok} label={rule.label} />
                                      ))}
                                    </div>
                                  )}

                                  <p className="text-xs text-muted-foreground">
                                    <span className="text-accent">*</span> Campos obligatorios
                                  </p>

                                  <Button
                                    type="button"
                                    variant="primary"
                                    size="lg"
                                    fullWidth
                                    iconLeft={<ArrowRight size={16} />}
                                    disabled={!step1Valid}
                                    onClick={() => {
                                      if (step1Valid) {
                                        setStepDir('forward')
                                        setSignupStep(2)
                                      }
                                    }}
                                    className={AUTH_SUBMIT}
                                  >
                                    Continuar
                                  </Button>

                                  <SsoDivider />
                                  <SsoButtons
                                    onGoogleClick={() => handleGoogleLogin()}
                                    disabled={googleLoading}
                                  />
                                </div>
                              ) : signupStep === 2 ? (
                                <div className="space-y-3.5">
                                  <p className="text-xs font-semibold text-muted-foreground">
                                    Paso 2 de 3: Datos de perfil
                                  </p>

                                  <AuthField label="Teléfono">
                                    <PhoneInput
                                      value={phone}
                                      onChange={setPhone}
                                      invalid={Boolean(fieldErrors.phone)}
                                      className={AUTH_INPUT_CLASS}
                                    />
                                    {fieldErrors.phone && <FieldError msg={fieldErrors.phone} />}
                                    {!fieldErrors.phone && <PhoneHint value={phone} />}
                                  </AuthField>

                                  <AuthField label="Documento de identidad">
                                    <DocumentField
                                      type={documentoTipo}
                                      number={documento}
                                      onType={setDocumentoTipo}
                                      onNumber={setDocumento}
                                      invalid={Boolean(
                                        fieldErrors.documento || fieldErrors.documento_tipo,
                                      )}
                                      className={AUTH_INPUT_CLASS}
                                    />
                                    {fieldErrors.documento_tipo && (
                                      <FieldError msg={fieldErrors.documento_tipo} />
                                    )}
                                    {fieldErrors.documento && (
                                      <FieldError msg={fieldErrors.documento} />
                                    )}
                                    {!fieldErrors.documento && !fieldErrors.documento_tipo && (
                                      <DocumentHint type={documentoTipo} number={documento} />
                                    )}
                                  </AuthField>

                                  <AuthField label="Cargo">
                                    <Input
                                      type="text"
                                      placeholder="Administrador, Capataz…"
                                      value={position}
                                      {...filteredInput(filterJobTitle, setPosition)}
                                      className={AUTH_INPUT_CLASS}
                                    />
                                    {fieldErrors.position && (
                                      <FieldError msg={fieldErrors.position} />
                                    )}
                                    {!fieldErrors.position && position.length > 0 && (
                                      <div className="mt-1.5 flex flex-col gap-1">
                                        <PwRule
                                          ok={position.trim().length >= 2}
                                          label="Al menos 2 caracteres"
                                        />
                                      </div>
                                    )}
                                  </AuthField>

                                  <p className="text-xs text-muted-foreground">
                                    <span className="text-accent">*</span> Campos obligatorios
                                  </p>

                                  <Button
                                    type="button"
                                    variant="primary"
                                    size="lg"
                                    fullWidth
                                    iconLeft={<ArrowRight size={16} />}
                                    disabled={!step2Valid}
                                    onClick={() => {
                                      if (step2Valid) {
                                        setStepDir('forward')
                                        setSignupStep(3)
                                      }
                                    }}
                                    className={AUTH_SUBMIT}
                                  >
                                    Continuar
                                  </Button>

                                  <div className="flex justify-center">
                                    <TextAction
                                      onClick={() => {
                                        setStepDir('back')
                                        setSignupStep(1)
                                      }}
                                      icon={<ArrowLeft size={14} />}
                                    >
                                      Volver al paso anterior
                                    </TextAction>
                                  </div>
                                </div>
                              ) : signupStep === 3 ? (
                                <form onSubmit={handleSignup} className="space-y-3.5" noValidate>
                                  <p className="text-xs font-semibold text-muted-foreground">
                                    Paso 3 de 3: Datos de empresa / finca
                                  </p>

                                  {signupError && <ErrorBanner message={signupError} />}

                                  <AuthField label="Nombre legal de la empresa">
                                    <Input
                                      type="text"
                                      placeholder="Agropecuaria La Esperanza S.A.S."
                                      value={nombreLegal}
                                      {...filteredInput(filterCompanyText, setNombreLegal)}
                                      className={AUTH_INPUT_CLASS}
                                    />
                                    {fieldErrors.nombre_legal && (
                                      <FieldError msg={fieldErrors.nombre_legal} />
                                    )}
                                    {!fieldErrors.nombre_legal && nombreLegal.length > 0 && (
                                      <div className="mt-1.5 flex flex-col gap-1">
                                        <PwRule
                                          ok={nombreLegal.trim().length >= 2}
                                          label="Al menos 2 caracteres"
                                        />
                                      </div>
                                    )}
                                  </AuthField>

                                  <AuthField label="NIT">
                                    <Input
                                      type="text"
                                      placeholder="900123456-7"
                                      value={nit}
                                      onChange={(e) => {
                                        setNit(filterNitStr(e.target.value))
                                        setNitError(null)
                                        setFieldErrors((prev) => {
                                          const updated = { ...prev }
                                          delete updated.nit
                                          return updated
                                        })
                                      }}
                                      className={AUTH_INPUT_CLASS}
                                    />
                                    {fieldErrors.nit && <FieldError msg={fieldErrors.nit} />}
                                    {!fieldErrors.nit && nitError && <FieldError msg={nitError} />}
                                    {!fieldErrors.nit && !nitError && nit.length > 0 && (
                                      <div className="mt-1.5 flex flex-col gap-1">
                                        <PwRule
                                          ok={nit.replace('-', '').length >= 8}
                                          label="Al menos 8 dígitos"
                                        />
                                        <PwRule
                                          ok={nit.replace('-', '').length <= 12}
                                          label="Máximo 12 dígitos"
                                        />
                                      </div>
                                    )}
                                  </AuthField>

                                  <AuthField label="Dirección">
                                    <Input
                                      type="text"
                                      placeholder="Vereda El Progreso, km 3"
                                      value={company_direction}
                                      {...filteredInput(filterAddressText, setCompanyDirection)}
                                      className={AUTH_INPUT_CLASS}
                                    />
                                    {fieldErrors.company_direction && (
                                      <FieldError msg={fieldErrors.company_direction} />
                                    )}
                                    {!fieldErrors.company_direction &&
                                      company_direction.length > 0 && (
                                        <div className="mt-1.5 flex flex-col gap-1">
                                          <PwRule
                                            ok={company_direction.trim().length >= 5}
                                            label="Al menos 5 caracteres"
                                          />
                                        </div>
                                      )}
                                  </AuthField>

                                  <AuthField
                                    label="Código de licencia"
                                    required={false}
                                    tip={LICENSE_TIP}
                                  >
                                    <Input
                                      type="text"
                                      placeholder="Opcional: si ya compraste un plan"
                                      value={licenseCode}
                                      onChange={(e) => setLicenseCode(e.target.value.toUpperCase())}
                                      className={AUTH_INPUT_CLASS}
                                    />
                                    <p className="text-xs text-muted-foreground mt-1">
                                      Sin código comienzas con 14 días de prueba gratis en el plan
                                      Semilla.
                                    </p>
                                  </AuthField>

                                  <AuthField
                                    label="Código de referido (opcional)"
                                    required={false}
                                    tip={REFERRAL_TIP}
                                  >
                                    <Input
                                      type="text"
                                      placeholder="Ej: DANI"
                                      value={referralCode}
                                      onChange={(e) =>
                                        setReferralCode(e.target.value.toUpperCase())
                                      }
                                      className={AUTH_INPUT_CLASS}
                                    />
                                    {fieldErrors.referral_code && (
                                      <FieldError msg={fieldErrors.referral_code} />
                                    )}
                                  </AuthField>

                                  <Checkbox
                                    checked={signupAcceptTerms}
                                    onCheckedChange={setSignupAcceptTerms}
                                    label={<TermsLabel />}
                                  />

                                  <p className="text-xs text-muted-foreground">
                                    <span className="text-accent">*</span> Campos obligatorios
                                  </p>

                                  <Button
                                    type="submit"
                                    variant="primary"
                                    size="lg"
                                    fullWidth
                                    iconLeft={<UserPlus size={16} />}
                                    loading={signupLoading}
                                    disabled={!step3Valid || !signupAcceptTerms || signupLoading}
                                    className={AUTH_SUBMIT}
                                  >
                                    Crear mi cuenta
                                  </Button>

                                  <div className="flex justify-center">
                                    <TextAction
                                      onClick={() => {
                                        setStepDir('back')
                                        setSignupStep(2)
                                      }}
                                      icon={<ArrowLeft size={14} />}
                                    >
                                      Volver al paso anterior
                                    </TextAction>
                                  </div>
                                </form>
                              ) : null}
                            </div>

                            <p className="mt-5 flex flex-wrap items-center justify-center gap-x-1.5 text-sm text-muted-foreground">
                              ¿Ya tienes cuenta?
                              <TextAction
                                onClick={() => setTab('login')}
                                icon={<LogIn size={14} />}
                              >
                                Inicia sesión
                              </TextAction>
                            </p>
                          </>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="relative mt-8 flex flex-col items-center gap-3 text-xs text-white/70 sm:flex-row sm:justify-between">
          <span>© 2026 TerraCore</span>
          <div className="flex gap-[18px]">
            <a
              target="_blank"
              href="https://terracoreapp.co/privacidad/"
              className="inline-flex items-center gap-1 hover:text-white transition-colors"
            >
              <ShieldCheck size={12} />
              Privacidad
            </a>
            <a
              target="_blank"
              href="https://terracoreapp.co/terminos/"
              className="inline-flex items-center gap-1 hover:text-white transition-colors"
            >
              <FileText size={12} />
              Términos
            </a>
            <a
              target="_blank"
              rel="noopener noreferrer"
              href={SUPPORT_URL}
              className="inline-flex items-center gap-1 hover:text-white transition-colors"
            >
              <LifeBuoy size={12} />
              Soporte
            </a>
          </div>
        </footer>
      </section>
    </div>
  )
}
