import {
  ArrowLeft,
  ArrowRight,
  Check,
  Cloud,
  KeyRound,
  Lock,
  LogIn,
  Mail,
  MailCheck,
  RotateCw,
  Sprout,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react'
import { useGoogleLogin } from '@react-oauth/google'
import React, { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { ForgotPasswordForm } from '@/features/auth/forgot-password-form'
import { AuthLayout } from '@/features/auth/auth-layout'
import { TermsLabel } from '@/features/auth/terms-label'
import { Notice } from '@/components/molecules/notice'
import { Button } from '@/components/ui/button'
import { CancelButton } from '@/components/ui/action-buttons'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { PhoneInput } from '@/components/ui/phone-input'
import { TextAction } from '@/components/ui/text-action'
import { DocumentField } from '@/components/shared/document-field'
import { InputGroup } from '@/components/molecules/input-group'
import { InlinePrompt } from '@/components/molecules/inline-prompt'
import { RequiredNote } from '@/components/molecules/required-note'
import { Emphasis, ScreenHeader } from '@/components/molecules/screen-header'
import { StepLabel } from '@/components/molecules/step-label'
import { GoogleIcon } from '@/components/ui/brand-icons'
import { Divider } from '@/components/ui/divider'
import type { FieldRuleItem } from '@/components/ui/field-rule'
import { PasswordToggle } from '@/components/ui/password-toggle'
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
import { requestLoginLocation, saveLoginLocation, type LoginLocation } from '@/lib/loginLocation'
import { createVault, dropVault, unlockSession } from '@/lib/offlineVault'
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

const TERMS_URL = 'https://terracoreapp.co/terminos/'
const PRIVACY_URL = 'https://terracoreapp.co/privacidad/'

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

const filterNitStr = filterNit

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
  const [googleTermsToken, setGoogleTermsToken] = useState<string | null>(null)
  const [googleTermsAccepted, setGoogleTermsAccepted] = useState(false)
  const [googleTermsError, setGoogleTermsError] = useState<string | null>(null)
  const [shareLoginLocation, setShareLoginLocation] = useState(false)
  const pendingLoginLocation = useRef<Promise<LoginLocation | null> | null>(null)

  // Signing in as a different account than the one this device last synced for wipes the
  // local database, unsynced changes included: ask first. Cancelling leaves the tokens unsaved.
  const [foreignPending, setForeignPending] = useState<{
    count: number
    proceed: () => void
  } | null>(null)
  // `afterSignIn` runs once the tokens are saved; without it (Google) the device forgets
  // any offline sign-in it held, since that belonged to a password session.
  const signIn = async (
    access: string,
    refresh: string,
    mustChangePw?: boolean,
    afterSignIn?: () => Promise<void>,
    loginLocation?: Promise<LoginLocation | null> | null,
  ) => {
    const go = () => {
      if (afterSignIn) void afterSignIn().catch(() => {})
      else dropVault()
      if (mustChangePw === undefined) login(access, refresh)
      else login(access, refresh, mustChangePw)
      if (loginLocation) {
        void loginLocation
          .then((location) => location && saveLoginLocation(access, location))
          .catch(() => {})
      }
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

  // Offline: the sealed session of this email opens with its password (`lib/offlineVault.ts`).
  const signInOffline = async () => {
    const result = await unlockSession(email, password)
    if (result.ok) {
      await signIn(result.session.access, result.session.refresh, undefined, async () => {})
      return
    }
    setLoginError(
      result.reason === 'wrong'
        ? 'Correo o contraseña incorrectos.'
        : 'Sin conexión. Sin internet solo puede entrar la última cuenta que inició sesión con contraseña en este dispositivo.',
    )
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoginTouched({ email: true, password: true })
    setLoginError(null)
    setLoginSuccess(null)
    setSessionEnded(false)
    if (!email.trim() || !isValidEmail(email) || !password.trim()) return
    const loginLocation =
      pendingLoginLocation.current ?? (shareLoginLocation ? requestLoginLocation() : null)
    pendingLoginLocation.current = null
    setLoginLoading(true)
    try {
      if (navigator.onLine === false) {
        await signInOffline()
        return
      }
      const { access, refresh, must_change_password } = await loginUser(email, password)
      await signIn(
        access,
        refresh,
        must_change_password,
        () => createVault(email, password),
        loginLocation,
      )
    } catch (err) {
      // No server reached: the account this device last opened can still come back in.
      if (err instanceof AuthError && err.status === 0) await signInOffline()
      else
        setLoginError(
          err instanceof AuthError ? err.message : 'Error inesperado. Intenta de nuevo.',
        )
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
    pendingLoginLocation.current = shareLoginLocation ? requestLoginLocation() : null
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

  const completeGoogleLogin = async (accessToken: string, acceptTerms = false) => {
    setGoogleLoading(true)
    if (acceptTerms) setGoogleTermsError(null)
    try {
      const res = await fetch('/api/v1/auth/google/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          access_token: accessToken,
          ...(acceptTerms && { accept_terms: true }),
        }),
      })
      // A 5xx from the proxy has no JSON body: that is a server error, not a
      // connection one, so it must not fall into the catch below.
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        if (!acceptTerms && data?.code === 'terms_required') {
          setGoogleTermsToken(accessToken)
          setGoogleTermsAccepted(false)
          setGoogleTermsError(null)
          return
        }
        if (acceptTerms) {
          setGoogleTermsToken(null)
          setGoogleTermsAccepted(false)
          setGoogleTermsError(null)
          if (res.status === 400 && data?.errors?.access_token) {
            setLoginError(
              'Tu sesión de Google venció y no creamos la cuenta. Vuelve a entrar con Google.',
            )
          } else {
            setLoginError(
              apiErrorMessage(data) ??
                (res.status >= 500
                  ? 'Error del servidor. Intenta más tarde.'
                  : 'Error al autenticar con Google.'),
            )
          }
          return
        }
        const message =
          apiErrorMessage(data) ??
          (res.status >= 500
            ? 'Error del servidor. Intenta más tarde.'
            : 'Error al autenticar con Google.')
        setLoginError(message)
        return
      }
      setGoogleTermsToken(null)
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
        await signIn(data.access, data.refresh, undefined, undefined, pendingLoginLocation.current)
      }
    } catch {
      if (acceptTerms) {
        setGoogleTermsToken(null)
        setGoogleTermsAccepted(false)
        setGoogleTermsError(null)
      }
      setLoginError('Error de conexión con Google.')
    } finally {
      setGoogleLoading(false)
    }
  }

  const handleGoogleLogin = useGoogleLogin({
    scope: GOOGLE_SCOPE,
    onSuccess: async (tokenResponse) => {
      await completeGoogleLogin(tokenResponse.access_token)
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
      await signIn(
        pendingAccess,
        pendingRefresh,
        undefined,
        undefined,
        pendingLoginLocation.current,
      )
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

  const minLength = (v: string, n: number): FieldRuleItem[] =>
    v.length > 0 ? [{ ok: v.trim().length >= n, label: `Al menos ${n} caracteres` }] : []
  const phoneRules = (v: string): FieldRuleItem[] => {
    if (!v) return []
    const error = phoneError(v)
    return [{ ok: error === null, label: error ?? 'Teléfono válido' }]
  }
  const documentRules = (type: DocumentType | '', number: string): FieldRuleItem[] => {
    if (!number) return []
    const error = documentError(type, number)
    return [{ ok: error === null, label: error ?? 'Documento válido' }]
  }
  const nitRules = (v: string): FieldRuleItem[] =>
    v.length > 0
      ? [
          { ok: v.replace('-', '').length >= 8, label: 'Al menos 8 dígitos' },
          { ok: v.replace('-', '').length <= 12, label: 'Máximo 12 dígitos' },
        ]
      : []
  /** An empty required field once left: its message; else the server's error, if any. */
  const emptyOr = (value: string, touchedField: boolean | undefined, message: string) =>
    touchedField && value.length === 0 ? message : undefined

  const googleButton = (
    <Button
      variant="outline"
      size="lg"
      fullWidth
      iconLeft={<GoogleIcon />}
      onClick={() => {
        pendingLoginLocation.current = shareLoginLocation ? requestLoginLocation() : null
        handleGoogleLogin()
      }}
      disabled={googleLoading}
    >
      Google
    </Button>
  )

  return (
    <AuthLayout
      overlay={
        <>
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
        </>
      }
    >
      {awaitingConfirmation ? (
        <div key="confirm" className="animate-tc-fade-up">
          <ScreenHeader
            align="center"
            icon={<MailCheck size={22} />}
            title="Confirma tu correo"
            subtitle={
              <>
                Ingresa el código que enviamos a <Emphasis>{confirmationEmail}</Emphasis>
              </>
            }
          />
          <form onSubmit={handleConfirmEmail} className="space-y-4" noValidate>
            {confirmError && <Notice tone="error">{confirmError}</Notice>}
            <InputGroup label="Código de confirmación" required size="lg">
              <Input
                type="text"
                inputMode="numeric"
                placeholder="000000"
                maxLength={6}
                value={confirmCode}
                onChange={(e) => setConfirmCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                autoComplete="one-time-code"
              />
            </InputGroup>
            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              loading={confirmLoading}
              disabled={confirmCode.length !== 6}
              iconLeft={<Check size={16} />}
            >
              Confirmar
            </Button>
            {resendSuccess && <Notice tone="success">{resendSuccess}</Notice>}
            {resendError && <Notice tone="error">{resendError}</Notice>}
          </form>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-2">
            {countdown > 0 ? (
              <Button variant="ghost" size="sm" disabled>
                Reenviar en {countdown}s
              </Button>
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
          <ScreenHeader title="Completa tu perfil" subtitle="Faltan unos datos para empezar." />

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
                <StepLabel step={1} total={2}>
                  Datos personales
                </StepLabel>
                {onboardingError && <Notice tone="error">{onboardingError}</Notice>}
                <InputGroup
                  label="Nombre completo"
                  required
                  size="lg"
                  error={emptyOr(
                    onboardingName,
                    touched.onboardingName,
                    'Escribe tu nombre completo.',
                  )}
                  rules={minLength(onboardingName, 2)}
                >
                  <Input
                    placeholder="Nombre completo"
                    value={onboardingName}
                    {...filteredInput(filterPersonName, setOnboardingName)}
                    onBlur={() => touch('onboardingName')}
                    autoComplete="name"
                    invalid={touched.onboardingName && onboardingName.trim().length < 2}
                  />
                </InputGroup>

                <InputGroup label="Teléfono" required size="lg" rules={phoneRules(onboardingPhone)}>
                  <PhoneInput value={onboardingPhone} onChange={setOnboardingPhone} />
                </InputGroup>

                <InputGroup
                  label="Documento de identidad"
                  required
                  size="lg"
                  rules={documentRules(onboardingDocTipo, onboardingDoc)}
                >
                  <DocumentField
                    type={onboardingDocTipo}
                    number={onboardingDoc}
                    onType={setOnboardingDocTipo}
                    onNumber={setOnboardingDoc}
                  />
                </InputGroup>

                <InputGroup label="Cargo" required size="lg" rules={minLength(onboardingCargo, 2)}>
                  <Input
                    placeholder="Ej. Capataz, Veterinario"
                    value={onboardingCargo}
                    {...filteredInput(filterJobTitle, setOnboardingCargo)}
                  />
                </InputGroup>

                <RequiredNote />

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
                >
                  Continuar
                </Button>
              </div>
            ) : (
              <div className="space-y-3.5">
                <StepLabel step={2} total={2}>
                  Datos de empresa / finca
                </StepLabel>
                {onboardingError && <Notice tone="error">{onboardingError}</Notice>}
                <InputGroup
                  label="Nombre legal de la empresa / finca"
                  required
                  size="lg"
                  rules={minLength(onboardingNombreLegal, 2)}
                >
                  <Input
                    placeholder="Hacienda La Esperanza S.A.S."
                    value={onboardingNombreLegal}
                    {...filteredInput(filterCompanyText, setOnboardingNombreLegal)}
                  />
                </InputGroup>

                <InputGroup label="NIT" required size="lg" rules={nitRules(onboardingNit)}>
                  <Input
                    placeholder="900123456-7"
                    value={onboardingNit}
                    onChange={(e) => setOnboardingNit(filterNitStr(e.target.value))}
                  />
                </InputGroup>

                <InputGroup
                  label="Dirección"
                  required
                  size="lg"
                  rules={minLength(onboardingCompanyDir, 5)}
                >
                  <Input
                    placeholder="Calle, ciudad"
                    value={onboardingCompanyDir}
                    {...filteredInput(filterAddressText, setOnboardingCompanyDir)}
                  />
                </InputGroup>

                <InputGroup label="Código de licencia" optional size="lg" tip={LICENSE_TIP}>
                  <Input
                    placeholder="Si ya compraste un plan"
                    value={onboardingLicense}
                    onChange={(e) => setOnboardingLicense(e.target.value.toUpperCase())}
                  />
                </InputGroup>

                <InputGroup label="Código de referido" optional size="lg" tip={REFERRAL_TIP}>
                  <Input
                    type="text"
                    placeholder="Ej: DANI"
                    value={onboardingReferral}
                    onChange={(e) => setOnboardingReferral(e.target.value.toUpperCase())}
                  />
                </InputGroup>

                <RequiredNote />

                <div className="flex gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    fullWidth
                    iconLeft={<ArrowLeft size={16} />}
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
          <ScreenHeader
            align="center"
            icon={<UserCheck size={22} />}
            title="Ya tienes una cuenta"
            subtitle={
              <>
                El número de identificación <Emphasis>{duplicateDoc}</Emphasis> ya está asociado a{' '}
                <Emphasis>{duplicateEmpresa}</Emphasis>.
              </>
            }
          >
            <p>
              Si quieres crear otra cuenta para otra empresa, contáctanos en{' '}
              <TextAction href="mailto:contact@luminaw.co">contact@luminaw.co</TextAction> para
              evaluar tu caso.
            </p>
          </ScreenHeader>

          <div className="flex flex-col gap-2.5">
            <Button
              href="mailto:contact@luminaw.co"
              variant="primary"
              size="lg"
              fullWidth
              iconLeft={<Mail size={16} />}
            >
              Contáctanos
            </Button>
            <Button
              variant="outline"
              size="lg"
              fullWidth
              iconLeft={<LogIn size={16} />}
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
          <ScreenHeader
            as="h1"
            title={
              googleTermsToken
                ? 'Aceptar los Términos para crear la cuenta'
                : tab === 'login'
                  ? 'Bienvenid@ de vuelta'
                  : 'Crea tu cuenta'
            }
            subtitle={
              googleTermsToken
                ? 'Google confirmó tu identidad. Para crear la cuenta necesitamos tu aceptación.'
                : tab === 'login'
                  ? 'Ingresa tus credenciales para continuar.'
                  : 'Completa tus datos para comenzar con TerraCore.'
            }
          />

          {/* Tab content */}
          <div key={tab} className="animate-tc-fade-up">
            {tab === 'login' ? (
              googleTermsToken ? (
                <section
                  className="w-full space-y-4"
                  role="region"
                  aria-label="Aceptar los Términos para crear la cuenta"
                >
                  {googleTermsError && <Notice tone="error">{googleTermsError}</Notice>}
                  <Checkbox
                    checked={googleTermsAccepted}
                    onCheckedChange={setGoogleTermsAccepted}
                    label={<TermsLabel />}
                  />
                  <div className="flex gap-3">
                    <Button
                      variant="outline"
                      size="lg"
                      fullWidth
                      iconLeft={<X size={16} />}
                      onClick={() => {
                        setGoogleTermsToken(null)
                        setGoogleTermsAccepted(false)
                        setGoogleTermsError(null)
                      }}
                    >
                      Cancelar
                    </Button>
                    <Button
                      variant="primary"
                      size="lg"
                      fullWidth
                      iconLeft={<Check size={16} />}
                      loading={googleLoading}
                      disabled={!googleTermsAccepted || googleLoading}
                      onClick={() => void completeGoogleLogin(googleTermsToken, true)}
                    >
                      Continuar
                    </Button>
                  </div>
                </section>
              ) : (
                <>
                  <form onSubmit={handleLogin} className="space-y-3.5" noValidate>
                    {loginSuccess && <Notice tone="success">{loginSuccess}</Notice>}
                    {sessionEnded && (
                      <Notice tone="warning">
                        Tu sesión terminó y debes iniciar sesión de nuevo. Si no puedes entrar, pide
                        a la persona administradora de tu cuenta que revise tu usuario.
                      </Notice>
                    )}
                    {loginError === 'ACCOUNT_INACTIVE' ? (
                      <Notice tone="warning">
                        Tu usuario ha sido <strong>desactivado</strong>. Contacta al administrador
                        de tu organización para que lo reactive.
                      </Notice>
                    ) : (
                      loginError && <Notice tone="error">{loginError}</Notice>
                    )}

                    <InputGroup
                      label="Correo electrónico"
                      required
                      size="lg"
                      error={loginTouched.email ? loginErrors.email : undefined}
                    >
                      <Input
                        type="email"
                        placeholder="tu@finca.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        onBlur={() => setLoginTouched((t) => ({ ...t, email: true }))}
                        autoComplete="email"
                        iconLeft={<Mail size={16} />}
                      />
                    </InputGroup>

                    <InputGroup
                      label="Contraseña"
                      required
                      size="lg"
                      error={loginTouched.password ? loginErrors.password : undefined}
                    >
                      <Input
                        type={showPassword ? 'text' : 'password'}
                        placeholder="Mínimo 10 caracteres"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        onBlur={() => setLoginTouched((t) => ({ ...t, password: true }))}
                        autoComplete="current-password"
                        iconLeft={<Lock size={16} />}
                        iconRight={
                          <PasswordToggle
                            shown={showPassword}
                            onToggle={() => setShowPassword((v) => !v)}
                          />
                        }
                      />
                    </InputGroup>

                    <div className="flex flex-col items-end gap-2">
                      <TextAction
                        onClick={() => setForgotPassword(true)}
                        icon={<KeyRound size={14} />}
                      >
                        ¿Olvidaste tu contraseña?
                      </TextAction>
                      {loginError && loginError !== 'ACCOUNT_INACTIVE' && (
                        <TextAction onClick={openConfirmFromLogin} icon={<MailCheck size={14} />}>
                          ¿No confirmaste tu correo? Ingresa tu código
                        </TextAction>
                      )}
                    </div>

                    <Checkbox
                      checked={shareLoginLocation}
                      onCheckedChange={setShareLoginLocation}
                      label={
                        <>
                          Compartir mi ubicación aproximada en este inicio de sesión{' '}
                          <span className="text-xs text-muted-foreground">
                            (Es opcional y se usa para conocer dónde se consume TerraCore.)
                          </span>
                        </>
                      }
                      size="sm"
                    />

                    <RequiredNote />

                    <Button
                      type="submit"
                      variant="primary"
                      size="lg"
                      fullWidth
                      loading={loginLoading}
                      disabled={loginLoading}
                      iconLeft={<LogIn size={16} />}
                    >
                      Entrar a TerraCore
                    </Button>

                    <Divider label="o continúa con" />
                    {googleButton}
                  </form>

                  <Notice tone="brand" icon={<Cloud size={16} />} className="mt-5 max-md:hidden">
                    Tus datos quedan disponibles sin conexión en este dispositivo.
                  </Notice>

                  <InlinePrompt
                    text="¿Primera vez en TerraCore?"
                    action="Crea tu cuenta"
                    icon={<UserPlus size={14} />}
                    onClick={() => setTab('signup')}
                  />
                </>
              )
            ) : (
              <>
                <div
                  key={signupStep}
                  className={
                    stepDir === 'forward' ? 'animate-tc-slide-in-right' : 'animate-tc-slide-in-left'
                  }
                >
                  {signupStep === 1 ? (
                    <div className="space-y-3.5">
                      <StepLabel step={1} total={3}>
                        Datos de acceso
                      </StepLabel>
                      <InputGroup
                        label="Nombre completo"
                        required
                        size="lg"
                        error={
                          fieldErrors.full_name ??
                          emptyOr(fullName, touched.fullName, 'Escribe tu nombre completo.')
                        }
                        rules={minLength(fullName, 2)}
                      >
                        <Input
                          type="text"
                          placeholder="María González"
                          value={fullName}
                          {...filteredInput(filterPersonName, setFullName)}
                          onBlur={() => touch('fullName')}
                          autoComplete="name"
                          invalid={touched.fullName && fullName.trim().length < 2}
                        />
                      </InputGroup>

                      <InputGroup
                        label="Correo electrónico"
                        required
                        size="lg"
                        error={fieldErrors.email}
                        rules={
                          signupEmail.length > 0
                            ? [
                                {
                                  ok: isValidEmail(signupEmail),
                                  label: 'Correo electrónico válido',
                                },
                              ]
                            : []
                        }
                      >
                        <Input
                          type="email"
                          placeholder="tu@finca.com"
                          value={signupEmail}
                          onChange={(e) => setSignupEmail(e.target.value)}
                          autoComplete="email"
                        />
                      </InputGroup>

                      <InputGroup
                        label="Contraseña"
                        required
                        size="lg"
                        error={fieldErrors.password}
                        rules={
                          signupPassword.length > 0
                            ? passwordChecks(signupPassword).map(({ rule, ok }) => ({
                                ok,
                                label: rule.label,
                              }))
                            : []
                        }
                      >
                        <Input
                          type={signupShowPassword ? 'text' : 'password'}
                          placeholder={PASSWORD_PLACEHOLDER}
                          value={signupPassword}
                          onChange={(e) => setSignupPassword(e.target.value)}
                          autoComplete="new-password"
                          iconRight={
                            <PasswordToggle
                              shown={signupShowPassword}
                              onToggle={() => setSignupShowPassword((v) => !v)}
                            />
                          }
                        />
                      </InputGroup>

                      <InputGroup
                        label="Confirmar contraseña"
                        required
                        size="lg"
                        rules={
                          confirmPassword.length > 0
                            ? [{ ok: passwordsMatch, label: 'Las contraseñas coinciden' }]
                            : []
                        }
                      >
                        <Input
                          type={signupShowPassword ? 'text' : 'password'}
                          placeholder="Repite la contraseña"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          autoComplete="new-password"
                          iconRight={
                            <PasswordToggle
                              shown={signupShowPassword}
                              onToggle={() => setSignupShowPassword((v) => !v)}
                            />
                          }
                        />
                      </InputGroup>

                      <RequiredNote />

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
                      >
                        Continuar
                      </Button>

                      <Divider label="o continúa con" />
                      {googleButton}
                    </div>
                  ) : signupStep === 2 ? (
                    <div className="space-y-3.5">
                      <StepLabel step={2} total={3}>
                        Datos de perfil
                      </StepLabel>

                      <InputGroup
                        label="Teléfono"
                        required
                        size="lg"
                        error={fieldErrors.phone}
                        rules={phoneRules(phone)}
                      >
                        <PhoneInput value={phone} onChange={setPhone} />
                      </InputGroup>

                      <InputGroup
                        label="Documento de identidad"
                        required
                        size="lg"
                        error={fieldErrors.documento_tipo ?? fieldErrors.documento}
                        rules={documentRules(documentoTipo, documento)}
                      >
                        <DocumentField
                          type={documentoTipo}
                          number={documento}
                          onType={setDocumentoTipo}
                          onNumber={setDocumento}
                        />
                      </InputGroup>

                      <InputGroup
                        label="Cargo"
                        required
                        size="lg"
                        error={fieldErrors.position}
                        rules={minLength(position, 2)}
                      >
                        <Input
                          type="text"
                          placeholder="Administrador, Capataz…"
                          value={position}
                          {...filteredInput(filterJobTitle, setPosition)}
                        />
                      </InputGroup>

                      <RequiredNote />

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
                      <StepLabel step={3} total={3}>
                        Datos de empresa / finca
                      </StepLabel>

                      {signupError && <Notice tone="error">{signupError}</Notice>}

                      <InputGroup
                        label="Nombre legal de la empresa"
                        required
                        size="lg"
                        error={fieldErrors.nombre_legal}
                        rules={minLength(nombreLegal, 2)}
                      >
                        <Input
                          type="text"
                          placeholder="Agropecuaria La Esperanza S.A.S."
                          value={nombreLegal}
                          {...filteredInput(filterCompanyText, setNombreLegal)}
                        />
                      </InputGroup>

                      <InputGroup
                        label="NIT"
                        required
                        size="lg"
                        error={fieldErrors.nit ?? nitError ?? undefined}
                        rules={nitRules(nit)}
                      >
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
                        />
                      </InputGroup>

                      <InputGroup
                        label="Dirección"
                        required
                        size="lg"
                        error={fieldErrors.company_direction}
                        rules={minLength(company_direction, 5)}
                      >
                        <Input
                          type="text"
                          placeholder="Vereda El Progreso, km 3"
                          value={company_direction}
                          {...filteredInput(filterAddressText, setCompanyDirection)}
                        />
                      </InputGroup>

                      <InputGroup
                        label="Código de licencia"
                        optional
                        size="lg"
                        tip={LICENSE_TIP}
                        helper="Sin código comienzas con 14 días de prueba gratis en el plan Semilla."
                      >
                        <Input
                          type="text"
                          placeholder="Si ya compraste un plan"
                          value={licenseCode}
                          onChange={(e) => setLicenseCode(e.target.value.toUpperCase())}
                        />
                      </InputGroup>

                      <InputGroup
                        label="Código de referido"
                        optional
                        size="lg"
                        tip={REFERRAL_TIP}
                        error={fieldErrors.referral_code}
                      >
                        <Input
                          type="text"
                          placeholder="Ej: DANI"
                          value={referralCode}
                          onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                        />
                      </InputGroup>

                      <Checkbox
                        checked={signupAcceptTerms}
                        onCheckedChange={setSignupAcceptTerms}
                        label={
                          <>
                            Acepto los{' '}
                            <TextAction href={TERMS_URL} onClick={(e) => e.stopPropagation()}>
                              Términos
                            </TextAction>{' '}
                            y la{' '}
                            <TextAction href={PRIVACY_URL} onClick={(e) => e.stopPropagation()}>
                              Política de privacidad
                            </TextAction>
                          </>
                        }
                      />

                      <Checkbox
                        checked={shareLoginLocation}
                        onCheckedChange={setShareLoginLocation}
                        label={
                          <>
                            Compartir mi ubicación aproximada al crear esta cuenta{' '}
                            <span className="text-xs text-muted-foreground">
                              (Es opcional y se usa para conocer dónde se consume TerraCore.)
                            </span>
                          </>
                        }
                        size="sm"
                      />

                      <RequiredNote />

                      <Button
                        type="submit"
                        variant="primary"
                        size="lg"
                        fullWidth
                        iconLeft={<UserPlus size={16} />}
                        loading={signupLoading}
                        disabled={!step3Valid || !signupAcceptTerms || signupLoading}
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

                <InlinePrompt
                  text="¿Ya tienes cuenta?"
                  action="Inicia sesión"
                  icon={<LogIn size={14} />}
                  onClick={() => setTab('login')}
                />
              </>
            )}
          </div>
        </>
      )}
    </AuthLayout>
  )
}
