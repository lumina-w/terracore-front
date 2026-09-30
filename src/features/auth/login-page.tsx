import {
  AlertCircle,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  MailCheck,
  UserCheck,
  X,
} from 'lucide-react'
import { useGoogleLogin } from '@react-oauth/google'
import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { cn } from '@/lib/utils'
import { ForgotPasswordForm } from '@/features/auth/forgot-password-form'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/context/auth-context'
import {
  AuthError,
  activateLicenseWithToken,
  confirmEmail,
  loginUser,
  registerUser,
} from '@/services/auth'
import { isStrongPassword, passwordChecks, PASSWORD_PLACEHOLDER } from '@/lib/password'
import { apiErrorMessage } from '@/lib/apiError'

// ────────────────────────────────────────────────────────────────────

function useLiveClock() {
  const fmt = () => {
    const n = new Date()
    return `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`
  }
  const [time, setTime] = useState(fmt)
  useEffect(() => {
    const id = setInterval(() => setTime(fmt()), 30000)
    return () => clearInterval(id)
  }, [])
  return time
}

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

const TermsLabel = () => (
  <>
    Acepto los{' '}
    <a
      target="_blank"
      href="https://terracoreapp.co/terminos/"
      className="inline-block text-white hover:text-accent-400 hover:scale-[1.03] transition-all duration-150"
      onClick={(e) => e.stopPropagation()}
    >
      Términos
    </a>{' '}
    y la{' '}
    <a
      target="_blank"
      href="https://terracoreapp.co/privacidad/"
      className="inline-block text-white hover:text-accent-400 hover:scale-[1.03] transition-all duration-150"
      onClick={(e) => e.stopPropagation()}
    >
      Política de privacidad
    </a>
  </>
)

function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-[10px] border border-destructive/30 bg-destructive/[0.12] px-3.5 py-3 text-sm text-[#EF9A9A] mb-3.5">
      <AlertCircle size={15} strokeWidth={2} className="mt-0.5 flex-shrink-0" />
      <span>{message}</span>
    </div>
  )
}

function InactiveAccountBanner() {
  return (
    <div className="flex items-start gap-2.5 rounded-[10px] border border-amber-500/30 bg-amber-500/[0.12] px-3.5 py-3 text-sm text-amber-300 mb-3.5">
      <AlertCircle size={15} strokeWidth={2} className="mt-0.5 flex-shrink-0 shrink-0" />
      <span>
        Tu usuario ha sido <strong>desactivado</strong>. Contacta al administrador de tu
        organización para que lo reactive.
      </span>
    </div>
  )
}

function SuccessBanner({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-[10px] border border-success/30 bg-success-100/[0.15] px-3.5 py-3 text-sm text-success-300 mb-3.5">
      <CheckCircle2 size={15} strokeWidth={2} className="mt-0.5 flex-shrink-0" />
      <span>{message}</span>
    </div>
  )
}

function DarkField({
  label,
  children,
  required = true,
}: {
  label: string
  children: React.ReactNode
  required?: boolean
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-[12.5px] font-medium text-background/90">
        {label}
        {required && <span className="text-accent-400 ml-0.5">*</span>}
      </label>
      {children}
    </div>
  )
}

// The support channel the landing already has: the WhatsApp in its footer, the
// number behind `WHATSAPP_NUMBER` in terracore-page (`src/utils/constants.ts`).
// The landing has no /soporte/ page to point at.
const SUPPORT_URL = 'https://wa.me/573108283088'

const DARK_INPUT =
  'h-[46px] rounded-[10px] bg-white/[0.04] border-white/10 text-background ' +
  'placeholder:text-background/30 text-[14.5px] group-hover:border-white/[0.18] ' +
  'focus:border-accent/65 focus:ring-accent/[0.12]'

const SSO_BTN =
  'h-[46px] rounded-[11px] border border-white/10 bg-white/[0.03] text-background ' +
  'inline-flex items-center justify-center gap-2.5 text-[13.5px] font-medium ' +
  'hover:bg-white/[0.07] hover:border-white/[0.18] transition-all duration-200 ' +
  'cursor-pointer active:scale-[0.98]'

const SUBMIT_BTN =
  'mt-1 h-[50px] rounded-xl bg-[linear-gradient(180deg,#ffffff_0%,#f0e9da_100%)] ' +
  'text-foreground border-0 shadow-[0_8px_22px_rgba(0,0,0,0.2),inset_0_-1px_0_rgba(0,0,0,0.08)] ' +
  'hover:-translate-y-px hover:shadow-[0_12px_26px_rgba(0,0,0,0.28)] ' +
  'transition-all duration-150 text-[14.5px] font-semibold ' +
  'cursor-pointer active:scale-[0.98]'

const isValidEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim())

function FieldError({ msg }: { msg: string | undefined }) {
  if (!msg) return null
  return <p className="text-[11.5px] text-red-400 mt-0.5">{msg}</p>
}

// Input filter helpers
const filterName = (v: string) => v.replace(/[^a-záéíóúüñA-ZÁÉÍÓÚÜÑ\s'.-]/g, '')
const filterPhone = (v: string) => v.replace(/[^\d\s+()-]/g, '')
const filterDocId = (v: string) => v.replace(/\D/g, '')
const filterNitStr = (v: string) => v.replace(/[^\d-]/g, '')
const filterLegal = (v: string) => v.replace(/[^a-záéíóúüñA-ZÁÉÍÓÚÜÑ\d\s.,()&-]/g, '')

function SsoDivider() {
  return (
    <div className="flex items-center gap-3.5 my-5">
      <span className="flex-1 h-px bg-white/10" />
      <span className="text-[11.5px] tracking-[0.2em] uppercase text-background/55">
        o continúa con
      </span>
      <span className="flex-1 h-px bg-white/10" />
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
    <button
      type="button"
      className={cn(SSO_BTN, 'w-full', disabled && 'opacity-50 cursor-not-allowed')}
      onClick={onGoogleClick}
      disabled={disabled}
    >
      <GoogleIcon />
      Google
    </button>
  )
}

function MosaicTile({
  src,
  caption,
  className,
}: {
  src: string
  caption: string
  className: string
}) {
  return (
    <div
      className={`relative rounded-2xl overflow-hidden bg-[#1a1a1a] border border-white/[0.04] ${className}`}
    >
      <img
        src={src}
        alt=""
        loading="lazy"
        className="absolute inset-0 w-full h-full object-cover [filter:grayscale(1)_contrast(1.05)_brightness(.88)] hover:[filter:grayscale(.4)_contrast(1.05)_brightness(.95)] hover:scale-[1.03] transition-all duration-[1200ms]"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-black/55 pointer-events-none" />
      <span className="absolute left-3.5 bottom-3 z-10 font-mono text-[10.5px] tracking-[0.04em] text-white/85">
        <span className="text-accent-400">▢ </span>
        {caption}
      </span>
    </div>
  )
}

function StatBadge({
  label,
  value,
  sub,
  position,
  delay = '0s',
}: {
  label: string
  value: React.ReactNode
  sub: string
  position: string
  delay?: string
}) {
  return (
    <div
      className={`absolute ${position} bg-black/[0.78] border border-white/10 backdrop-blur-[10px] rounded-xl px-3.5 py-3 text-background z-[3] shadow-[0_16px_40px_rgba(0,0,0,0.5)] animate-tc-float`}
      style={{ animationDelay: delay }}
    >
      <div className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.16em] text-accent-400 uppercase mb-1.5">
        <span className="w-1.5 h-1.5 rounded-full bg-accent shadow-[0_0_0_4px_rgba(217,119,6,0.18)] flex-shrink-0" />
        {label}
      </div>
      <div className="font-sans font-bold text-[24px] tracking-[-0.02em] leading-none">{value}</div>
      <div className="text-background/62 text-[11.5px] mt-1">{sub}</div>
    </div>
  )
}

function PwRule({ ok, label }: { ok: boolean; label: string }) {
  return (
    <div className="flex items-center gap-1.5 text-[11.5px]">
      {ok ? (
        <Check size={12} className="text-green-400 shrink-0" />
      ) : (
        <X size={12} className="text-white/30 shrink-0" />
      )}
      <span className={ok ? 'text-green-400' : 'text-white/40'}>{label}</span>
    </div>
  )
}

export function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const clock = useLiveClock()

  const [tab, setTab] = useState<'login' | 'signup'>('login')

  // Login
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(false)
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
  const [onboardingNombreLegal, setOnboardingNombreLegal] = useState('')
  const [onboardingNit, setOnboardingNit] = useState('')
  const [onboardingCompanyDir, setOnboardingCompanyDir] = useState('')
  const [onboardingLicense, setOnboardingLicense] = useState('')
  const [onboardingLoading, setOnboardingLoading] = useState(false)
  const [onboardingError, setOnboardingError] = useState<string | null>(null)

  // Duplicate document view
  const [duplicateAccount, setDuplicateAccount] = useState(false)
  const [duplicateDoc, setDuplicateDoc] = useState('')
  const [duplicateEmpresa, setDuplicateEmpresa] = useState('')

  const [loginTouched, setLoginTouched] = useState({ email: false, password: false })
  const [googleLoading, setGoogleLoading] = useState(false)

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoginTouched({ email: true, password: true })
    setLoginError(null)
    setLoginSuccess(null)
    if (!email.trim() || !isValidEmail(email) || !password.trim()) return
    setLoginLoading(true)
    try {
      const { access, refresh, must_change_password } = await loginUser(email, password)
      login(access, refresh, rememberMe, must_change_password)
      navigate(must_change_password ? '/cambiar-clave' : '/panel')
    } catch (err) {
      setLoginError(err instanceof AuthError ? err.message : 'Error inesperado. Intenta de nuevo.')
    } finally {
      setLoginLoading(false)
    }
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
      )
      setConfirmationEmail(signupEmail)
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
        body: JSON.stringify({ email: confirmationEmail }),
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
    onSuccess: async (tokenResponse) => {
      setGoogleLoading(true)
      try {
        const res = await fetch('/api/v1/auth/google/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ access_token: tokenResponse.access_token }),
        })
        const data = await res.json()
        if (!res.ok) {
          setLoginError(data.detail || 'Error al autenticar con Google.')
          return
        }
        if (data.is_new_user) {
          setPendingAccess(data.access)
          setPendingRefresh(data.refresh)
          setOnboardingName('')
          setGoogleOnboarding(true)
        } else {
          login(data.access, data.refresh)
          navigate('/panel')
        }
      } catch {
        setLoginError('Error de conexión con Google.')
      } finally {
        setGoogleLoading(false)
      }
    },
    onError: () => {
      setLoginError('Google canceló la autenticación.')
      setGoogleLoading(false)
    },
  })

  const handleOnboardingSubmit = async () => {
    setOnboardingError(null)
    setOnboardingLoading(true)
    try {
      const body: Record<string, string> = {
        farm_name: onboardingNombreLegal.trim(),
        nombre_legal: onboardingNombreLegal.trim(),
        nit: onboardingNit.trim(),
        phone: onboardingPhone,
        position: onboardingCargo,
        documento: onboardingDoc,
        company_direction: onboardingCompanyDir,
      }
      if (onboardingName.trim()) body.full_name = onboardingName.trim()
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
      if (code) {
        try {
          await activateLicenseWithToken(pendingAccess, code)
        } catch (err) {
          const reason = err instanceof AuthError ? err.message : 'Error inesperado.'
          setOnboardingError(
            `Guardamos tus datos, pero no pudimos activar la licencia: ${reason} ` +
              'Corrige el código o déjalo vacío para continuar.',
          )
          return
        }
      }
      login(pendingAccess, pendingRefresh)
      navigate('/panel')
    } catch {
      setOnboardingError('Error de conexión. Intenta de nuevo.')
    } finally {
      setOnboardingLoading(false)
    }
  }

  const onboardingStep1Valid =
    onboardingPhone.replace(/\D/g, '').length >= 6 &&
    onboardingCargo.trim().length >= 2 &&
    onboardingDoc.length >= 4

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
    phone.trim().length >= 6 && position.trim().length >= 2 && documento.trim().length >= 4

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
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-[1.05fr_1fr]">
      {/* ── LEFT: dark form panel ───────────────────────────── */}
      <section className="relative overflow-hidden flex flex-col text-background px-10 lg:px-14 py-10 bg-[radial-gradient(120%_80%_at_110%_110%,rgba(217,119,6,0.55),transparent_55%),radial-gradient(90%_70%_at_0%_0%,rgba(40,90,68,0.85),transparent_60%),linear-gradient(155deg,#0D2A1F_0%,#1B4332_45%,#6B3705_95%)]">
        {/* Brand */}
        <header className="flex items-center gap-3 relative z-10 flex-shrink-0">
          <div className="w-[42px] h-[42px]grid place-items-center flex-shrink-0">
            <img
              src="/logo.png"
              alt="TerraCore"
              className="w-[42h-[30px] object-contain brightness-110"
            />
          </div>
          <div>
            <p className="font-sans font-bold text-base leading-none tracking-tight text-background">
              TerraCore
            </p>
            <p className="text-[10.5px] tracking-[0.18em] uppercase font-medium text-accent mt-[5px]">
              Campo inteligente
            </p>
          </div>
        </header>

        {/* Form area */}
        <div className="flex-1 flex items-center justify-center py-8 relative z-10">
          <div className="w-full max-w-[440px]">
            {awaitingConfirmation ? (
              <div key="confirm" className="animate-tc-fade-up">
                <div className="mb-6 text-center">
                  <div className="w-12 h-12 rounded-full bg-accent/15 flex items-center justify-center mx-auto mb-4">
                    <MailCheck size={22} className="text-accent" />
                  </div>
                  <h2 className="text-xl font-semibold text-background leading-snug mb-1">
                    Confirma tu correo
                  </h2>
                  <p className="text-sm text-background/62">
                    Ingresa el código que enviamos a{' '}
                    <span className="font-medium text-background">{confirmationEmail}</span>
                  </p>
                </div>
                <form onSubmit={handleConfirmEmail} className="space-y-4" noValidate>
                  {confirmError && <ErrorBanner message={confirmError} />}
                  <DarkField label="Código de confirmación">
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
                      className={DARK_INPUT}
                    />
                  </DarkField>
                  <Button
                    type="submit"
                    variant="primary"
                    fullWidth
                    loading={confirmLoading}
                    disabled={confirmCode.length !== 6}
                    className={SUBMIT_BTN}
                  >
                    Confirmar
                  </Button>
                </form>

                {resendSuccess && <SuccessBanner message={resendSuccess} />}
                {resendError && <ErrorBanner message={resendError} />}

                <div className="mt-4 flex items-center justify-center gap-4 text-[13px]">
                  {countdown > 0 ? (
                    <span className="text-background/45">Reenviar en {countdown}s</span>
                  ) : (
                    <button
                      type="button"
                      disabled={resending}
                      onClick={handleResend}
                      className="text-accent-400 hover:underline hover:text-accent-300 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {resending ? 'Enviando…' : '¿No recibiste el código? Reenviar'}
                    </button>
                  )}
                  <span className="text-white/20">|</span>
                  <button
                    type="button"
                    className="text-white/55 hover:text-accent-400 hover:underline transition-colors cursor-pointer"
                    onClick={() => {
                      setAwaitingConfirmation(false)
                      setConfirmCode('')
                      setConfirmError(null)
                      setResendError(null)
                      setResendSuccess(null)
                      setCountdown(0)
                    }}
                  >
                    Volver al registro
                  </button>
                </div>
              </div>
            ) : forgotPassword ? (
              <div className="bg-card rounded-xl p-6 shadow-lg">
                <ForgotPasswordForm onBack={() => setForgotPassword(false)} />
              </div>
            ) : googleOnboarding ? (
              <div className="animate-tc-fade-up">
                <div className="mb-5">
                  <h2 className="font-bold text-[28px] text-background leading-tight mb-1">
                    Completa tu perfil
                  </h2>
                  <p className="text-background/60 text-sm">
                    {onboardingStep === 1
                      ? 'Paso 1 de 2 — Datos personales'
                      : 'Paso 2 de 2 — Datos de empresa / finca'}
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
                      <DarkField label="Tu nombre" required={false}>
                        <Input
                          placeholder="Nombre completo"
                          value={onboardingName}
                          onChange={(e) => setOnboardingName(filterName(e.target.value))}
                          className={DARK_INPUT}
                        />
                        {onboardingName.length > 0 && (
                          <div className="mt-1.5 flex flex-col gap-1">
                            <PwRule
                              ok={onboardingName.trim().length >= 2}
                              label="Al menos 2 caracteres"
                            />
                          </div>
                        )}
                      </DarkField>

                      <DarkField label="Teléfono">
                        <Input
                          placeholder="+57 300 000 0000"
                          value={onboardingPhone}
                          onChange={(e) => setOnboardingPhone(filterPhone(e.target.value))}
                          className={DARK_INPUT}
                        />
                        {onboardingPhone.length > 0 && (
                          <div className="mt-1.5 flex flex-col gap-1">
                            <PwRule
                              ok={onboardingPhone.replace(/\D/g, '').length >= 6}
                              label="Al menos 6 dígitos"
                            />
                          </div>
                        )}
                      </DarkField>

                      <DarkField label="Documento de identidad">
                        <Input
                          placeholder="Ej. 1032000000"
                          value={onboardingDoc}
                          onChange={(e) => setOnboardingDoc(filterDocId(e.target.value))}
                          className={DARK_INPUT}
                        />
                        {onboardingDoc.length > 0 && (
                          <div className="mt-1.5 flex flex-col gap-1">
                            <PwRule ok={onboardingDoc.length >= 4} label="Al menos 4 dígitos" />
                          </div>
                        )}
                      </DarkField>

                      <DarkField label="Cargo">
                        <Input
                          placeholder="Ej. Capataz, Veterinario"
                          value={onboardingCargo}
                          onChange={(e) => setOnboardingCargo(e.target.value)}
                          className={DARK_INPUT}
                        />
                        {onboardingCargo.length > 0 && (
                          <div className="mt-1.5 flex flex-col gap-1">
                            <PwRule
                              ok={onboardingCargo.trim().length >= 2}
                              label="Al menos 2 caracteres"
                            />
                          </div>
                        )}
                      </DarkField>

                      <Button
                        type="button"
                        variant="primary"
                        fullWidth
                        disabled={!onboardingStep1Valid}
                        onClick={() => {
                          setOnboardingStepDir('forward')
                          setOnboardingStep(2)
                        }}
                        className={SUBMIT_BTN}
                      >
                        Continuar
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-3.5">
                      <DarkField label="Nombre legal de la empresa / finca">
                        <Input
                          placeholder="Hacienda La Esperanza S.A.S."
                          value={onboardingNombreLegal}
                          onChange={(e) => setOnboardingNombreLegal(filterLegal(e.target.value))}
                          className={DARK_INPUT}
                        />
                        {onboardingNombreLegal.length > 0 && (
                          <div className="mt-1.5 flex flex-col gap-1">
                            <PwRule
                              ok={onboardingNombreLegal.trim().length >= 2}
                              label="Al menos 2 caracteres"
                            />
                          </div>
                        )}
                      </DarkField>

                      <DarkField label="NIT">
                        <Input
                          placeholder="900123456-7"
                          value={onboardingNit}
                          onChange={(e) => setOnboardingNit(filterNitStr(e.target.value))}
                          className={DARK_INPUT}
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
                      </DarkField>

                      <DarkField label="Dirección">
                        <Input
                          placeholder="Calle, ciudad"
                          value={onboardingCompanyDir}
                          onChange={(e) => setOnboardingCompanyDir(e.target.value)}
                          className={DARK_INPUT}
                        />
                        {onboardingCompanyDir.length > 0 && (
                          <div className="mt-1.5 flex flex-col gap-1">
                            <PwRule
                              ok={onboardingCompanyDir.trim().length >= 5}
                              label="Al menos 5 caracteres"
                            />
                          </div>
                        )}
                      </DarkField>

                      <DarkField label="Código de licencia" required={false}>
                        <Input
                          placeholder="Opcional"
                          value={onboardingLicense}
                          onChange={(e) => setOnboardingLicense(e.target.value.toUpperCase())}
                          className={DARK_INPUT}
                        />
                      </DarkField>

                      <div className="flex gap-3 mt-1">
                        <Button
                          type="button"
                          variant="secondary"
                          fullWidth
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
                          fullWidth
                          loading={onboardingLoading}
                          disabled={!onboardingStep2Valid || onboardingLoading}
                          className={SUBMIT_BTN}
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
                  <div className="w-12 h-12 rounded-full bg-accent/15 flex items-center justify-center mx-auto mb-4">
                    <UserCheck size={22} className="text-accent" />
                  </div>
                  <h2 className="text-xl font-semibold text-background leading-snug mb-1">
                    Ya tienes una cuenta
                  </h2>
                  <p className="text-sm text-background/62 mt-2 leading-relaxed">
                    El número de identificación{' '}
                    <span className="font-semibold text-background">{duplicateDoc}</span> ya está
                    asociado a{' '}
                    <span className="font-semibold text-background">{duplicateEmpresa}</span>.
                  </p>
                  <p className="text-sm text-background/55 mt-3 leading-relaxed max-w-[360px] mx-auto">
                    Si quieres crear otra cuenta para otra empresa, contáctanos en{' '}
                    <a
                      href="mailto:contact@luminaw.co"
                      className="text-accent-400 hover:text-accent-300 transition-colors"
                    >
                      contact@luminaw.co
                    </a>{' '}
                    para evaluar tu caso.
                  </p>
                </div>

                <div className="flex flex-col gap-2.5 mt-6">
                  <a
                    href="mailto:contact@luminaw.co"
                    className={cn(SUBMIT_BTN, 'flex items-center justify-center no-underline')}
                  >
                    Contáctanos
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setDuplicateAccount(false)
                      setDuplicateDoc('')
                      setDuplicateEmpresa('')
                      setTab('login')
                    }}
                    className="h-[46px] rounded-xl border border-white/15 bg-white/[0.04] text-background text-[14px] font-medium hover:bg-white/[0.08] hover:border-white/25 transition-all duration-150 cursor-pointer active:scale-[0.98]"
                  >
                    Volver al login
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Eyebrow */}
                <span className="inline-flex items-center gap-2 text-[11px] tracking-[0.22em] uppercase text-accent-300 bg-accent/[0.12] border border-accent/[0.32] px-3 py-[7px] rounded-full font-medium">
                  <span className="w-[6px] h-[6px] rounded-full bg-accent shadow-[0_0_0_4px_rgba(217,119,6,0.2)] flex-shrink-0" />
                  Plataforma agrícola
                </span>

                {/* Hero title */}
                <h1 className="font-sans font-bold text-[46px] leading-[1.05] tracking-[-0.025em] mt-[22px] mb-3 text-background">
                  Campo <em className="not-italic text-accent-400 font-bold">inteligente</em>
                </h1>

                <p className="text-background/66 text-base leading-[1.55] mb-7 max-w-[380px]">
                  Controla inventario, producción y salud animal en una sola plataforma diseñada
                  para el campo moderno.
                </p>

                {/* Glass tabs */}
                <div
                  className="relative grid grid-cols-2 gap-1 bg-white/[0.05] border border-white/10 rounded-xl p-1 mb-[22px]"
                  role="tablist"
                >
                  <span
                    className={`absolute top-1 bottom-1 w-[calc(50%-4px)] bg-background rounded-[9px] shadow-[0_2px_8px_rgba(0,0,0,0.18)] z-0 transition-transform duration-[350ms] ease-[cubic-bezier(0.6,0.05,0.2,1)] ${tab === 'signup' ? 'translate-x-full' : 'translate-x-0'}`}
                    aria-hidden="true"
                  />
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'login'}
                    onClick={() => setTab('login')}
                    className={`relative z-10 py-[11px] px-3.5 rounded-[9px] text-[13.5px] font-medium transition-colors duration-[250ms] cursor-pointer ${tab === 'login' ? 'text-foreground' : 'text-background/62'}`}
                  >
                    Iniciar sesión
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'signup'}
                    onClick={() => setTab('signup')}
                    className={`relative z-10 py-[11px] px-3.5 rounded-[9px] text-[13.5px] font-medium transition-colors duration-[250ms] cursor-pointer ${tab === 'signup' ? 'text-foreground' : 'text-background/62'}`}
                  >
                    Crear cuenta
                  </button>
                </div>

                {/* Tab content */}
                <div key={tab} className="animate-tc-fade-up">
                  {tab === 'login' ? (
                    <>
                      {loginSuccess && <SuccessBanner message={loginSuccess} />}
                      {loginError === 'ACCOUNT_INACTIVE' ? (
                        <InactiveAccountBanner />
                      ) : (
                        loginError && <ErrorBanner message={loginError} />
                      )}

                      <form onSubmit={handleLogin} className="space-y-3.5" noValidate>
                        <DarkField label="Correo electrónico">
                          <Input
                            type="email"
                            placeholder="tu@finca.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            onBlur={() => setLoginTouched((t) => ({ ...t, email: true }))}
                            autoComplete="email"
                            className={DARK_INPUT}
                          />
                          <FieldError msg={loginTouched.email ? loginErrors.email : undefined} />
                        </DarkField>

                        <DarkField label="Contraseña">
                          <Input
                            type={showPassword ? 'text' : 'password'}
                            placeholder="Mínimo 10 caracteres"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            onBlur={() => setLoginTouched((t) => ({ ...t, password: true }))}
                            autoComplete="current-password"
                            className={DARK_INPUT}
                            iconRight={
                              <button
                                type="button"
                                onClick={() => setShowPassword((v) => !v)}
                                aria-label={
                                  showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'
                                }
                                className="text-background/60 hover:text-background transition-colors"
                              >
                                {showPassword ? (
                                  <EyeOff size={16} strokeWidth={1.75} />
                                ) : (
                                  <Eye size={16} strokeWidth={1.75} />
                                )}
                              </button>
                            }
                          />
                          <FieldError
                            msg={loginTouched.password ? loginErrors.password : undefined}
                          />
                        </DarkField>

                        <div className="flex items-center justify-between gap-4 mt-1.5 mb-[22px]">
                          <Checkbox
                            checked={rememberMe}
                            onCheckedChange={setRememberMe}
                            label="Recordarme"
                            className="[&>span:last-child>span]:text-white"
                          />
                          <button
                            type="button"
                            onClick={() => setForgotPassword(true)}
                            className="text-[13px] font-medium flex-shrink-0 text-white hover:text-accent-400 hover:scale-[1.03] transition-all duration-150 cursor-pointer"
                          >
                            ¿Olvidaste tu contraseña?
                          </button>
                        </div>
                        <p className="text-[11.5px] text-white/40 -mt-1">
                          <span className="text-accent-400">*</span> Campos obligatorios
                        </p>

                        <Button
                          type="submit"
                          variant="primary"
                          fullWidth
                          loading={loginLoading}
                          disabled={loginLoading}
                          className={SUBMIT_BTN}
                        >
                          Entrar a TerraCore
                        </Button>

                        <SsoDivider />
                        <SsoButtons
                          onGoogleClick={() => handleGoogleLogin()}
                          disabled={googleLoading}
                        />
                      </form>

                      <p className="mt-[22px] text-[13px] text-white/55 text-center">
                        ¿Primera vez en TerraCore?{' '}
                        <button
                          type="button"
                          onClick={() => setTab('signup')}
                          className="font-medium text-white hover:text-accent-400 hover:scale-[1.03] transition-all duration-150 cursor-pointer"
                        >
                          Crea tu cuenta
                        </button>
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
                            <DarkField label="Nombre completo">
                              <Input
                                type="text"
                                placeholder="María González"
                                value={fullName}
                                onChange={(e) => setFullName(filterName(e.target.value))}
                                autoComplete="name"
                                className={DARK_INPUT}
                              />
                              {fieldErrors.full_name && <FieldError msg={fieldErrors.full_name} />}
                              {!fieldErrors.full_name && fullName.length > 0 && (
                                <div className="mt-1.5 flex flex-col gap-1">
                                  <PwRule
                                    ok={fullName.trim().length >= 2}
                                    label="Al menos 2 caracteres"
                                  />
                                </div>
                              )}
                            </DarkField>

                            <DarkField label="Correo electrónico">
                              <Input
                                type="email"
                                placeholder="tu@finca.com"
                                value={signupEmail}
                                onChange={(e) => setSignupEmail(e.target.value)}
                                autoComplete="email"
                                className={DARK_INPUT}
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
                            </DarkField>

                            <DarkField label="Contraseña">
                              <Input
                                type={signupShowPassword ? 'text' : 'password'}
                                placeholder={PASSWORD_PLACEHOLDER}
                                value={signupPassword}
                                onChange={(e) => setSignupPassword(e.target.value)}
                                autoComplete="new-password"
                                className={DARK_INPUT}
                                iconRight={
                                  <button
                                    type="button"
                                    onClick={() => setSignupShowPassword((v) => !v)}
                                    aria-label={
                                      signupShowPassword
                                        ? 'Ocultar contraseña'
                                        : 'Mostrar contraseña'
                                    }
                                    className="text-background/60 hover:text-background transition-colors"
                                  >
                                    {signupShowPassword ? (
                                      <EyeOff size={16} strokeWidth={1.75} />
                                    ) : (
                                      <Eye size={16} strokeWidth={1.75} />
                                    )}
                                  </button>
                                }
                              />
                              {fieldErrors.password && <FieldError msg={fieldErrors.password} />}
                            </DarkField>

                            <DarkField label="Confirmar contraseña">
                              <Input
                                type={signupShowPassword ? 'text' : 'password'}
                                placeholder="Repite la contraseña"
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                                autoComplete="new-password"
                                className={DARK_INPUT}
                                iconRight={
                                  <button
                                    type="button"
                                    onClick={() => setSignupShowPassword((v) => !v)}
                                    aria-label={
                                      signupShowPassword
                                        ? 'Ocultar contraseña'
                                        : 'Mostrar contraseña'
                                    }
                                    className="text-background/60 hover:text-background transition-colors"
                                  >
                                    {signupShowPassword ? (
                                      <EyeOff size={16} strokeWidth={1.75} />
                                    ) : (
                                      <Eye size={16} strokeWidth={1.75} />
                                    )}
                                  </button>
                                }
                              />
                              {confirmPassword.length > 0 && (
                                <div className="mt-1.5 flex flex-col gap-1">
                                  <PwRule ok={passwordsMatch} label="Las contraseñas coinciden" />
                                </div>
                              )}
                            </DarkField>

                            {signupPassword.length > 0 && (
                              <div className="flex flex-col gap-1 px-0.5">
                                {passwordChecks(signupPassword).map(({ rule, ok }) => (
                                  <PwRule key={rule.key} ok={ok} label={rule.label} />
                                ))}
                              </div>
                            )}

                            <p className="text-[11.5px] text-white/40">
                              <span className="text-accent-400">*</span> Campos obligatorios
                            </p>

                            <Button
                              type="button"
                              variant="primary"
                              fullWidth
                              disabled={!step1Valid}
                              onClick={() => {
                                if (step1Valid) {
                                  setStepDir('forward')
                                  setSignupStep(2)
                                }
                              }}
                              className={SUBMIT_BTN}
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
                            <p className="text-[11.5px] text-white/50">
                              Paso 2 de 3 — Datos de perfil
                            </p>

                            <DarkField label="Teléfono">
                              <Input
                                type="tel"
                                placeholder="+57 300 000 0000"
                                value={phone}
                                onChange={(e) => setPhone(filterPhone(e.target.value))}
                                autoComplete="tel"
                                className={DARK_INPUT}
                              />
                              {fieldErrors.phone && <FieldError msg={fieldErrors.phone} />}
                              {!fieldErrors.phone && phone.length > 0 && (
                                <div className="mt-1.5 flex flex-col gap-1">
                                  <PwRule
                                    ok={phone.replace(/\D/g, '').length >= 6}
                                    label="Al menos 6 dígitos"
                                  />
                                </div>
                              )}
                            </DarkField>

                            <DarkField label="Documento de identidad">
                              <Input
                                type="text"
                                placeholder="CC, Pasaporte…"
                                value={documento}
                                onChange={(e) => setDocumento(filterDocId(e.target.value))}
                                className={DARK_INPUT}
                              />
                              {fieldErrors.documento && <FieldError msg={fieldErrors.documento} />}
                              {!fieldErrors.documento && documento.length > 0 && (
                                <div className="mt-1.5 flex flex-col gap-1">
                                  <PwRule
                                    ok={documento.trim().length >= 4}
                                    label="Al menos 4 caracteres"
                                  />
                                </div>
                              )}
                            </DarkField>

                            <DarkField label="Cargo">
                              <Input
                                type="text"
                                placeholder="Administrador, Capataz…"
                                value={position}
                                onChange={(e) => setPosition(filterName(e.target.value))}
                                className={DARK_INPUT}
                              />
                              {fieldErrors.position && <FieldError msg={fieldErrors.position} />}
                              {!fieldErrors.position && position.length > 0 && (
                                <div className="mt-1.5 flex flex-col gap-1">
                                  <PwRule
                                    ok={position.trim().length >= 2}
                                    label="Al menos 2 caracteres"
                                  />
                                </div>
                              )}
                            </DarkField>

                            <p className="text-[11.5px] text-white/40">
                              <span className="text-accent-400">*</span> Campos obligatorios
                            </p>

                            <Button
                              type="button"
                              variant="primary"
                              fullWidth
                              disabled={!step2Valid}
                              onClick={() => {
                                if (step2Valid) {
                                  setStepDir('forward')
                                  setSignupStep(3)
                                }
                              }}
                              className={SUBMIT_BTN}
                            >
                              Continuar
                            </Button>

                            <button
                              type="button"
                              onClick={() => {
                                setStepDir('back')
                                setSignupStep(1)
                              }}
                              className="text-[13px] mt-2 w-full text-center text-white hover:text-accent-400 hover:scale-[1.03] transition-all duration-150 cursor-pointer"
                            >
                              Volver al paso anterior
                            </button>
                          </div>
                        ) : signupStep === 3 ? (
                          <form onSubmit={handleSignup} className="space-y-3.5" noValidate>
                            <p className="text-[11.5px] text-white/50">
                              Paso 3 de 3 — Datos de empresa / finca
                            </p>

                            {signupError && <ErrorBanner message={signupError} />}

                            <DarkField label="Nombre legal de la empresa">
                              <Input
                                type="text"
                                placeholder="Agropecuaria La Esperanza S.A.S."
                                value={nombreLegal}
                                onChange={(e) => setNombreLegal(filterLegal(e.target.value))}
                                className={DARK_INPUT}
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
                            </DarkField>

                            <DarkField label="NIT">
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
                                className={DARK_INPUT}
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
                            </DarkField>

                            <DarkField label="Dirección">
                              <Input
                                type="text"
                                placeholder="Vereda El Progreso, km 3"
                                value={company_direction}
                                onChange={(e) => setCompanyDirection(e.target.value)}
                                className={DARK_INPUT}
                              />
                              {fieldErrors.company_direction && (
                                <FieldError msg={fieldErrors.company_direction} />
                              )}
                              {!fieldErrors.company_direction && company_direction.length > 0 && (
                                <div className="mt-1.5 flex flex-col gap-1">
                                  <PwRule
                                    ok={company_direction.trim().length >= 5}
                                    label="Al menos 5 caracteres"
                                  />
                                </div>
                              )}
                            </DarkField>

                            <DarkField label="Código de licencia" required={false}>
                              <Input
                                type="text"
                                placeholder="Opcional — si ya compraste un plan"
                                value={licenseCode}
                                onChange={(e) => setLicenseCode(e.target.value.toUpperCase())}
                                className={DARK_INPUT}
                              />
                              <p className="text-[11.5px] text-white/45 mt-1">
                                Sin código comienzas con 14 días de prueba gratis en el plan
                                Semilla.
                              </p>
                            </DarkField>

                            <DarkField label="Código de referido (opcional)" required={false}>
                              <Input
                                type="text"
                                placeholder="Ej: DANI"
                                value={referralCode}
                                onChange={(e) => setReferralCode(e.target.value)}
                                className={DARK_INPUT}
                              />
                            </DarkField>

                            <Checkbox
                              checked={signupAcceptTerms}
                              onCheckedChange={setSignupAcceptTerms}
                              label={<TermsLabel />}
                              className="[&>span:last-child>span]:text-white"
                            />

                            <p className="text-[11.5px] text-white/40">
                              <span className="text-accent-400">*</span> Campos obligatorios
                            </p>

                            <Button
                              type="submit"
                              variant="primary"
                              fullWidth
                              loading={signupLoading}
                              disabled={!step3Valid || !signupAcceptTerms || signupLoading}
                              className={SUBMIT_BTN}
                            >
                              Crear mi cuenta
                            </Button>

                            <button
                              type="button"
                              onClick={() => {
                                setStepDir('back')
                                setSignupStep(2)
                              }}
                              className="text-[13px] mt-2 w-full text-center text-white hover:text-accent-400 hover:scale-[1.03] transition-all duration-150 cursor-pointer"
                            >
                              Volver al paso anterior
                            </button>
                          </form>
                        ) : null}
                      </div>

                      <p className="mt-[22px] text-[13px] text-white/55 text-center">
                        ¿Ya tienes cuenta?{' '}
                        <button
                          type="button"
                          onClick={() => setTab('login')}
                          className="font-medium text-white hover:text-accent-400 hover:scale-[1.03] transition-all duration-150 cursor-pointer"
                        >
                          Inicia sesión
                        </button>
                      </p>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Footer */}
        <footer className="relative z-10 flex flex-col items-center gap-3 sm:flex-row sm:justify-between sm:items-center text-background/55 text-xs pt-6 border-t border-white/10 flex-shrink-0">
          <span>© 2026 TerraCore</span>
          <div className="flex gap-[18px]">
            <a
              target="_blank"
              href="https://terracoreapp.co/privacidad/"
              className="hover:text-background transition-colors"
            >
              Privacidad
            </a>
            <a
              target="_blank"
              href="https://terracoreapp.co/terminos/"
              className="hover:text-background transition-colors"
            >
              Términos
            </a>
            <a
              target="_blank"
              rel="noopener noreferrer"
              href={SUPPORT_URL}
              className="hover:text-background transition-colors"
            >
              Soporte
            </a>
          </div>
        </footer>
      </section>

      {/* ── RIGHT: photo mosaic ─────────────────────────────── */}
      <aside
        className="hidden lg:block relative bg-black overflow-hidden"
        aria-label="Galería de campo"
      >
        {/* Live clock */}
        <div className="absolute top-[30px] left-[30px] z-[4] inline-flex items-center gap-2.5 font-mono text-[10.5px] tracking-[0.22em] text-background uppercase bg-black/55 border border-white/10 px-3 py-2 rounded-full backdrop-blur-sm">
          <span className="w-1.5 h-1.5 rounded-full bg-accent flex-shrink-0" />
          Vista en vivo · {clock}
        </div>

        {/* Mosaic */}
        <div className="absolute inset-0 grid grid-cols-[1.2fr_.9fr_1fr] grid-rows-[1.1fr_.9fr_1.1fr] gap-2.5 p-2.5">
          <MosaicTile
            src="https://images.unsplash.com/photo-1596733430284-f7437764b1a9?q=80&w=1470&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D"
            caption="ganadería bovina · colombia"
            className="col-start-1 row-start-1 row-end-3"
          />
          <MosaicTile
            src="https://images.unsplash.com/photo-1606677661991-446cea8ee182?q=80&w=687&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D"
            caption="ganado de carne · antioquia"
            className="col-start-2 row-start-1"
          />
          <MosaicTile
            src="https://images.unsplash.com/photo-1777875095420-c7724bfce2a5?q=80&w=687&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D"
            caption="cultivo de plátano · urabá"
            className="col-start-3 row-start-1 row-end-3"
          />
          <MosaicTile
            src="https://images.unsplash.com/photo-1694105073180-9e7dc1a83fbe?q=80&w=1476&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D"
            caption="almacenamiento · insumos agrícolas"
            className="col-start-2 row-start-2"
          />
          <MosaicTile
            src="https://plus.unsplash.com/premium_photo-1754337748729-c4af037b9152?q=80&w=1374&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D"
            caption="vista aérea · colombia agropecuaria"
            className="col-start-2 col-end-4 row-start-3"
          />
        </div>

        {/* Floating badges */}
        <StatBadge
          position="top-[46px] right-[46px] min-w-[200px]"
          delay="0s"
          label="sector agropecuario · colombia"
          value={
            <>
              8.4
              <span className="text-[13px] text-background/62 font-normal"> % del PIB</span>
            </>
          }
          sub="crecimiento 2024 · DANE"
        />
        <StatBadge
          position="bottom-[215px] left-8 min-w-[210px]"
          delay="1.2s"
          label="hato bovino · colombia"
          value="+29.6M"
          sub="cabezas de ganado · ICA 2023"
        />
        <StatBadge
          position="bottom-[34px] right-[34px] min-w-[230px]"
          label="producción láctea · colombia"
          value={
            <>
              7.300
              <span className="text-[13px] text-background/62 font-normal">M L</span>
            </>
          }
          sub="litros anuales · Fedegán"
        />

        {/* Quote */}
        <div className="absolute left-[30px] bottom-[120px] z-[4] max-w-[340px] font-sans italic font-normal text-[22px] leading-[1.3] text-background">
          "El campo no espera.
          <br />
          Tu información tampoco."
          <span className="block mt-2.5 font-mono text-[10.5px] tracking-[0.16em] text-background/55 not-italic uppercase">
            — TerraCore · campo inteligente
          </span>
        </div>
      </aside>
    </div>
  )
}
