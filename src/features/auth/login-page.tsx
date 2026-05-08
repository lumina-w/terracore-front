import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  MailCheck,
} from "lucide-react";
import { useGoogleLogin } from "@react-oauth/google";
import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import { cn } from "@/lib/utils";
import { ForgotPasswordForm } from "@/features/auth/forgot-password-form";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/auth-context";
import {
  AuthError,
  confirmEmail,
  loginUser,
  registerUser,
} from "@/services/auth";

// ────────────────────────────────────────────────────────────────────

function useLiveClock() {
  const fmt = () => {
    const n = new Date();
    return `${String(n.getHours()).padStart(2, "0")}:${String(n.getMinutes()).padStart(2, "0")}`;
  };
  const [time, setTime] = useState(fmt);
  useEffect(() => {
    const id = setInterval(() => setTime(fmt()), 30000);
    return () => clearInterval(id);
  }, []);
  return time;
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
  );
}

function MicrosoftIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#F25022" d="M0 0h11v11H0z" />
      <path fill="#7FBA00" d="M13 0h11v11H13z" />
      <path fill="#00A4EF" d="M0 13h11v11H0z" />
      <path fill="#FFB900" d="M13 13h11v11H13z" />
    </svg>
  );
}

const TermsLabel = () => (
  <>
    Acepto los{" "}
    <a
      target="_blank" href="https://terracoreapp.co/terminos/"
      className="text-white/75 hover:text-white transition-colors"
      onClick={(e) => e.stopPropagation()}
    >
      Términos
    </a>{" "}
    y la{" "}
    <a
      target="_blank" href="https://terracoreapp.co/privacidad/"
      className="text-white/75 hover:text-white transition-colors"
      onClick={(e) => e.stopPropagation()}
    >
      Política de privacidad
    </a>
  </>
);

function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-[10px] border border-destructive/30 bg-destructive/[0.12] px-3.5 py-3 text-sm text-[#EF9A9A] mb-3.5">
      <AlertCircle size={15} strokeWidth={2} className="mt-0.5 flex-shrink-0" />
      <span>{message}</span>
    </div>
  );
}

function SuccessBanner({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-[10px] border border-success/30 bg-success-100/[0.15] px-3.5 py-3 text-sm text-success-300 mb-3.5">
      <CheckCircle2
        size={15}
        strokeWidth={2}
        className="mt-0.5 flex-shrink-0"
      />
      <span>{message}</span>
    </div>
  );
}

function DarkField({
  label,
  children,
  required = true,
}: {
  label: string;
  children: React.ReactNode;
  required?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-[12.5px] font-medium text-background/90">
        {label}
        {required && <span className="text-accent-400 ml-0.5">*</span>}
      </label>
      {children}
    </div>
  );
}

const DARK_INPUT =
  "h-[46px] rounded-[10px] bg-white/[0.04] border-white/10 text-background " +
  "placeholder:text-background/30 text-[14.5px] group-hover:border-white/[0.18] " +
  "focus:border-accent/65 focus:ring-accent/[0.12]";

const SSO_BTN =
  "h-[46px] rounded-[11px] border border-white/10 bg-white/[0.03] text-background " +
  "inline-flex items-center justify-center gap-2.5 text-[13.5px] font-medium " +
  "hover:bg-white/[0.07] hover:border-white/[0.18] transition-all duration-200 " +
  "cursor-pointer active:scale-[0.98]";

const SUBMIT_BTN =
  "mt-1 h-[50px] rounded-xl bg-[linear-gradient(180deg,#ffffff_0%,#f0e9da_100%)] " +
  "text-foreground border-0 shadow-[0_8px_22px_rgba(0,0,0,0.2),inset_0_-1px_0_rgba(0,0,0,0.08)] " +
  "hover:-translate-y-px hover:shadow-[0_12px_26px_rgba(0,0,0,0.28)] " +
  "transition-all duration-150 text-[14.5px] font-semibold " +
  "cursor-pointer active:scale-[0.98]";

function SsoDivider() {
  return (
    <div className="flex items-center gap-3.5 my-5">
      <span className="flex-1 h-px bg-white/10" />
      <span className="text-[11.5px] tracking-[0.2em] uppercase text-background/55">
        o continúa con
      </span>
      <span className="flex-1 h-px bg-white/10" />
    </div>
  );
}

function SsoButtons({ onGoogleClick }: { onGoogleClick: () => void }) {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      <button type="button" className={SSO_BTN} onClick={onGoogleClick}>
        <GoogleIcon />
        Google
      </button>
      <div className="relative group">
        <button type="button" className={cn(SSO_BTN, 'w-full opacity-40 cursor-not-allowed')} disabled>
          <MicrosoftIcon />
          Microsoft
        </button>
        <span className="pointer-events-none absolute bottom-full left-1/2
                         -translate-x-1/2 mb-2 px-2.5 py-1.5 rounded-md
                         bg-primary-900 text-white text-[11px] font-medium
                         whitespace-nowrap opacity-0 group-hover:opacity-100
                         transition-opacity duration-[120ms] z-50">
          Próximamente
        </span>
      </div>
    </div>
  );
}

function MosaicTile({
  src,
  caption,
  className,
}: {
  src: string;
  caption: string;
  className: string;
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
  );
}

function StatBadge({
  label,
  value,
  sub,
  position,
}: {
  label: string;
  value: React.ReactNode;
  sub: string;
  position: string;
}) {
  return (
    <div
      className={`absolute ${position} bg-black/[0.78] border border-white/10 backdrop-blur-[10px] rounded-xl px-3.5 py-3 text-background z-[3] shadow-[0_16px_40px_rgba(0,0,0,0.5)]`}
    >
      <div className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.16em] text-accent-400 uppercase mb-1.5">
        <span className="w-1.5 h-1.5 rounded-full bg-accent shadow-[0_0_0_4px_rgba(217,119,6,0.18)] flex-shrink-0" />
        {label}
      </div>
      <div className="font-sans font-bold text-[24px] tracking-[-0.02em] leading-none">
        {value}
      </div>
      <div className="text-background/62 text-[11.5px] mt-1">{sub}</div>
    </div>
  );
}

function PwRule({ ok, label }: { ok: boolean; label: string }) {
  return (
    <div className="flex items-center gap-1.5 text-[11.5px]">
      <span className={ok ? "text-green-400" : "text-white/30"}>
        {ok ? "✓" : "×"}
      </span>
      <span className={ok ? "text-green-400" : "text-white/40"}>{label}</span>
    </div>
  );
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const clock = useLiveClock();

  const [tab, setTab] = useState<"login" | "signup">("login");

  // Login
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginSuccess, setLoginSuccess] = useState<string | null>(() => {
    const flag = sessionStorage.getItem("resetSuccess");
    if (flag) {
      sessionStorage.removeItem("resetSuccess");
      return "Contraseña actualizada. Inicia sesión para continuar.";
    }
    return null;
  });

  // Signup
  const [signupStep, setSignupStep] = useState<1 | 2>(1)
  const [fullName, setFullName] = useState("");
  const [farmName, setFarmName] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("")
  const [signupShowPassword, setSignupShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [signupAcceptTerms, setSignupAcceptTerms] = useState(false);
  const [licenseCode, setLicenseCode] = useState('');
  const [phone, setPhone] = useState('')
  const [cargo, setCargo] = useState('')
  const [documento, setDocumento] = useState('')
  const [direccion, setDireccion] = useState('')
  const [signupLoading, setSignupLoading] = useState(false);
  const [signupError, setSignupError] = useState<string | null>(null);

  // Email confirmation
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false);
  const [confirmationEmail, setConfirmationEmail] = useState("");
  const [confirmCode, setConfirmCode] = useState("");
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  // Forgot password
  const [forgotPassword, setForgotPassword] = useState(false);

  // Google onboarding
  const [pendingAccess,     setPendingAccess]      = useState('')
  const [pendingRefresh,    setPendingRefresh]     = useState('')
  const [googleOnboarding,  setGoogleOnboarding]  = useState(false)
  const [onboardingName,    setOnboardingName]    = useState('')
  const [onboardingFarm,    setOnboardingFarm]    = useState('')
  const [onboardingPhone,   setOnboardingPhone]   = useState('')
  const [onboardingCargo,   setOnboardingCargo]   = useState('')
  const [onboardingDoc,     setOnboardingDoc]     = useState('')
  const [onboardingDir,     setOnboardingDir]     = useState('')
  const [onboardingLoading, setOnboardingLoading] = useState(false)
  const [onboardingError,   setOnboardingError]   = useState<string | null>(null)

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginSuccess(null);
    if (!email.trim() || !password.trim()) {
      setLoginError("Completa todos los campos requeridos.");
      return;
    }
    setLoginLoading(true);
    try {
      const { access, refresh } = await loginUser(email, password);
      login(access, refresh);
      navigate("/dashboard");
    } catch (err) {
      setLoginError(
        err instanceof AuthError
          ? err.message
          : "Error inesperado. Intenta de nuevo.",
      );
    } finally {
      setLoginLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setSignupError(null);
    setSignupLoading(true);
    try {
      await registerUser(fullName, signupEmail, signupPassword, farmName, licenseCode, phone, cargo, documento, direccion);
      setConfirmationEmail(signupEmail);
      setAwaitingConfirmation(true);
    } catch (err) {
      setSignupError(
        err instanceof AuthError
          ? err.message
          : "Error inesperado. Intenta de nuevo.",
      );
    } finally {
      setSignupLoading(false);
    }
  };

  const handleConfirmEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setConfirmError(null);
    setConfirmLoading(true);
    try {
      await confirmEmail(confirmationEmail, confirmCode);
      setAwaitingConfirmation(false);
      setConfirmCode("");
      setConfirmationEmail("");
      setTab("login");
      setLoginSuccess("¡Cuenta activada! Inicia sesión para continuar.");
    } catch (err) {
      setConfirmError(
        err instanceof AuthError
          ? err.message
          : "Error inesperado. Intenta de nuevo.",
      );
    } finally {
      setConfirmLoading(false);
    }
  };

  const handleGoogleLogin = useGoogleLogin({
    onSuccess: async (tokenResponse) => {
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
          navigate('/dashboard')
        }
      } catch {
        setLoginError('Error de conexión con Google.')
      }
    },
    onError: () => {
      setLoginError('Google canceló la autenticación.')
    },
  })

  const handleOnboardingSubmit = async () => {
    setOnboardingError(null)
    setOnboardingLoading(true)
    try {
      const body: Record<string, string> = {
        farm_name: onboardingFarm,
        phone:     onboardingPhone,
        cargo:     onboardingCargo,
        documento: onboardingDoc,
        direccion: onboardingDir,
      }
      if (onboardingName.trim()) body.full_name = onboardingName.trim()
      const res = await fetch('/api/v1/auth/users/me/', {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${pendingAccess}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      })
      if (!res.ok) {
        const d = await res.json()
        setOnboardingError(d.detail || 'Error al guardar los datos.')
        return
      }
      login(pendingAccess, pendingRefresh)
      navigate('/dashboard')
    } catch {
      setOnboardingError('Error de conexión. Intentá de nuevo.')
    } finally {
      setOnboardingLoading(false)
    }
  }

  const onboardingValid =
    onboardingFarm.trim().length >= 2 &&
    onboardingPhone.trim().length >= 6 &&
    onboardingCargo.trim().length >= 2 &&
    onboardingDoc.trim().length >= 4 &&
    onboardingDir.trim().length >= 5

  const isPasswordValid =
    signupPassword.length >= 10 &&
    /[A-Z]/.test(signupPassword) &&
    /[a-z]/.test(signupPassword) &&
    /[^A-Za-z0-9]/.test(signupPassword);

  const passwordsMatch = signupPassword === confirmPassword && confirmPassword.length > 0

  const step1Valid =
    fullName.trim().length >= 2 &&
    farmName.trim().length >= 2 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(signupEmail) &&
    isPasswordValid &&
    passwordsMatch

  const step2Valid =
    phone.trim().length >= 6 &&
    cargo.trim().length >= 2 &&
    documento.trim().length >= 4 &&
    direccion.trim().length >= 5

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-[1.05fr_1fr]">
      {/* ── LEFT: dark form panel ───────────────────────────── */}
      <section className="relative overflow-hidden flex flex-col text-background px-10 lg:px-14 py-10 bg-[radial-gradient(120%_80%_at_110%_110%,rgba(217,119,6,0.55),transparent_55%),radial-gradient(90%_70%_at_0%_0%,rgba(40,90,68,0.85),transparent_60%),linear-gradient(155deg,#0D2A1F_0%,#1B4332_45%,#6B3705_95%)]">
        {/* Brand */}
        <header className="flex items-center gap-3 relative z-10 flex-shrink-0">
          <div className="w-[42px] h-[42px] rounded-[10px] bg-white/[0.08] border border-white/[0.14] overflow-hidden grid place-items-center flex-shrink-0">
            <img
              src="/logo.png"
              alt="TerraCore"
              className="w-[30px] h-[30px] object-contain brightness-110"
            />
          </div>
          <div>
            <p className="font-sans font-bold text-base leading-none tracking-tight text-background">
              TerraCore
            </p>
            <p className="text-[10.5px] tracking-[0.18em] uppercase font-medium text-background/60 mt-[5px]">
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
                    Ingresa el código que enviamos a{" "}
                    <span className="font-medium text-background">
                      {confirmationEmail}
                    </span>
                  </p>
                </div>
                <form
                  onSubmit={handleConfirmEmail}
                  className="space-y-4"
                  noValidate
                >
                  {confirmError && <ErrorBanner message={confirmError} />}
                  <DarkField label="Código de confirmación">
                    <Input
                      type="text"
                      inputMode="numeric"
                      placeholder="000000"
                      maxLength={6}
                      value={confirmCode}
                      onChange={(e) =>
                        setConfirmCode(
                          e.target.value.replace(/\D/g, "").slice(0, 6),
                        )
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
                <button
                  type="button"
                  className="mt-5 w-full text-sm text-center text-background/62 hover:text-background transition-colors"
                  onClick={() => {
                    setAwaitingConfirmation(false);
                    setConfirmCode("");
                    setConfirmError(null);
                  }}
                >
                  ← Volver al registro
                </button>
              </div>
            ) : forgotPassword ? (
              <div className="bg-card rounded-xl p-6 shadow-lg">
                <ForgotPasswordForm onBack={() => setForgotPassword(false)} />
              </div>
            ) : googleOnboarding ? (
              <div className="animate-tc-fade-up">
                <div className="mb-6">
                  <h2 className="font-bold text-[28px] text-background leading-tight mb-1">
                    Completa tu perfil
                  </h2>
                  <p className="text-background/60 text-sm">
                    Solo falta un paso para empezar a usar TerraCore.
                  </p>
                </div>

                {onboardingError && <ErrorBanner message={onboardingError} />}

                <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
                  <DarkField label="Tu nombre" required={false}>
                    <Input placeholder="Nombre completo" value={onboardingName}
                      onChange={e => setOnboardingName(e.target.value)}
                      className={DARK_INPUT} />
                  </DarkField>

                  <DarkField label="Nombre de tu finca">
                    <Input placeholder="Hacienda La Esperanza" value={onboardingFarm}
                      onChange={e => setOnboardingFarm(e.target.value)}
                      className={DARK_INPUT} />
                  </DarkField>

                  <DarkField label="Teléfono">
                    <Input placeholder="+57 300 000 0000" value={onboardingPhone}
                      onChange={e => setOnboardingPhone(e.target.value)}
                      className={DARK_INPUT} />
                  </DarkField>

                  <DarkField label="Cargo">
                    <Input placeholder="Ej. Capataz, Veterinario" value={onboardingCargo}
                      onChange={e => setOnboardingCargo(e.target.value)}
                      className={DARK_INPUT} />
                  </DarkField>

                  <DarkField label="Documento de identidad">
                    <Input placeholder="Ej. 1.032.000.000" value={onboardingDoc}
                      onChange={e => setOnboardingDoc(e.target.value)}
                      className={DARK_INPUT} />
                  </DarkField>

                  <DarkField label="Dirección">
                    <Input placeholder="Calle, ciudad" value={onboardingDir}
                      onChange={e => setOnboardingDir(e.target.value)}
                      className={DARK_INPUT} />
                  </DarkField>
                </div>

                <Button
                  type="button"
                  variant="primary"
                  fullWidth
                  loading={onboardingLoading}
                  disabled={!onboardingValid || onboardingLoading}
                  className={cn(SUBMIT_BTN, 'mt-5')}
                  onClick={handleOnboardingSubmit}
                >
                  Empezar a usar TerraCore →
                </Button>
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
                  Gestión{" "}
                  <em className="not-italic text-accent-400 font-bold">
                    inteligente
                  </em>
                  <br />
                  para tu finca.
                </h1>

                <p className="text-background/66 text-base leading-[1.55] mb-7 max-w-[380px]">
                  Controla inventario, producción y salud animal en una sola
                  plataforma diseñada para el campo moderno.
                </p>

                {/* Glass tabs */}
                <div
                  className="relative grid grid-cols-2 gap-1 bg-white/[0.05] border border-white/10 rounded-xl p-1 mb-[22px]"
                  role="tablist"
                >
                  <span
                    className={`absolute top-1 bottom-1 w-[calc(50%-4px)] bg-background rounded-[9px] shadow-[0_2px_8px_rgba(0,0,0,0.18)] z-0 transition-transform duration-[350ms] ease-[cubic-bezier(0.6,0.05,0.2,1)] ${tab === "signup" ? "translate-x-full" : "translate-x-0"}`}
                    aria-hidden="true"
                  />
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "login"}
                    onClick={() => setTab("login")}
                    className={`relative z-10 py-[11px] px-3.5 rounded-[9px] text-[13.5px] font-medium transition-colors duration-[250ms] cursor-pointer ${tab === "login" ? "text-foreground" : "text-background/62"}`}
                  >
                    Iniciar sesión
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "signup"}
                    onClick={() => setTab("signup")}
                    className={`relative z-10 py-[11px] px-3.5 rounded-[9px] text-[13.5px] font-medium transition-colors duration-[250ms] cursor-pointer ${tab === "signup" ? "text-foreground" : "text-background/62"}`}
                  >
                    Crear cuenta
                  </button>
                </div>

                {/* Tab content */}
                <div key={tab} className="animate-tc-fade-up">
                  {tab === "login" ? (
                    <>
                      {loginSuccess && <SuccessBanner message={loginSuccess} />}
                      {loginError && <ErrorBanner message={loginError} />}

                      <form
                        onSubmit={handleLogin}
                        className="space-y-3.5"
                        noValidate
                      >
                        <DarkField label="Correo electrónico">
                          <Input
                            type="email"
                            placeholder="tu@finca.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            autoComplete="email"
                            className={DARK_INPUT}
                          />
                        </DarkField>

                        <DarkField label="Contraseña">
                          <Input
                            type={showPassword ? "text" : "password"}
                            placeholder="Mínimo 10 caracteres"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            autoComplete="current-password"
                            className={DARK_INPUT}
                            iconRight={
                              <button
                                type="button"
                                onClick={() => setShowPassword((v) => !v)}
                                aria-label={
                                  showPassword
                                    ? "Ocultar contraseña"
                                    : "Mostrar contraseña"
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
                        </DarkField>

                        <div className="flex items-center justify-between gap-4 mt-1.5 mb-[22px]">
                          <Checkbox
                            checked={rememberMe}
                            onCheckedChange={setRememberMe}
                            label="Recordarme"
                            className="text-white"
                          />
                          <button
                            type="button"
                            onClick={() => setForgotPassword(true)}
                            className="text-[13px] text-white/75 font-medium hover:text-white transition-colors flex-shrink-0 cursor-pointer"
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
                        <SsoButtons onGoogleClick={() => handleGoogleLogin()} />
                      </form>

                      <p className="mt-[22px] text-[13px] text-white/55 text-center">
                        ¿Primera vez en TerraCore?{" "}
                        <button
                          type="button"
                          onClick={() => setTab("signup")}
                          className="text-white/80 font-medium hover:text-white transition-colors cursor-pointer"
                        >
                          Crea tu cuenta
                        </button>
                      </p>
                    </>
                  ) : (
                    <>
                      {signupError && <ErrorBanner message={signupError} />}

                      {signupStep === 1 ? (
                        <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
                          <DarkField label="Nombre completo">
                            <Input
                              type="text"
                              placeholder="María González"
                              value={fullName}
                              onChange={(e) => setFullName(e.target.value)}
                              autoComplete="name"
                              className={DARK_INPUT}
                            />
                          </DarkField>

                          <DarkField label="Nombre de tu finca">
                            <Input
                              type="text"
                              placeholder="Hacienda La Esperanza"
                              value={farmName}
                              onChange={(e) => setFarmName(e.target.value)}
                              className={DARK_INPUT}
                            />
                          </DarkField>

                          <div className="col-span-2">
                            <DarkField label="Correo electrónico">
                              <Input
                                type="email"
                                placeholder="tu@finca.com"
                                value={signupEmail}
                                onChange={(e) => setSignupEmail(e.target.value)}
                                autoComplete="email"
                                className={DARK_INPUT}
                              />
                            </DarkField>
                          </div>

                          <DarkField label="Contraseña">
                            <Input
                              type={signupShowPassword ? "text" : "password"}
                              placeholder="Mínimo 10 caracteres"
                              value={signupPassword}
                              onChange={(e) => setSignupPassword(e.target.value)}
                              autoComplete="new-password"
                              className={DARK_INPUT}
                              iconRight={
                                <button
                                  type="button"
                                  onClick={() => setSignupShowPassword((v) => !v)}
                                  aria-label={signupShowPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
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
                            {signupPassword.length > 0 && (
                              <div className="mt-2 flex flex-col gap-1">
                                <PwRule ok={signupPassword.length >= 10} label="10 caracteres" />
                                <PwRule ok={/[A-Z]/.test(signupPassword)} label="Una mayúscula" />
                                <PwRule ok={/[a-z]/.test(signupPassword)} label="Una minúscula" />
                                <PwRule ok={/[^A-Za-z0-9]/.test(signupPassword)} label="Un símbolo" />
                              </div>
                            )}
                          </DarkField>

                          <DarkField label="Confirmar contraseña">
                            <Input
                              type={showConfirmPassword ? 'text' : 'password'}
                              placeholder="Repetí la contraseña"
                              value={confirmPassword}
                              onChange={(e) => setConfirmPassword(e.target.value)}
                              autoComplete="new-password"
                              className={DARK_INPUT}
                              iconRight={
                                <button
                                  type="button"
                                  onClick={() => setShowConfirmPassword(v => !v)}
                                  aria-label={showConfirmPassword ? 'Ocultar' : 'Mostrar'}
                                  className="text-background/60 hover:text-background transition-colors"
                                >
                                  {showConfirmPassword
                                    ? <EyeOff size={16} strokeWidth={1.75} />
                                    : <Eye size={16} strokeWidth={1.75} />}
                                </button>
                              }
                            />
                            {confirmPassword.length > 0 && !passwordsMatch && (
                              <p className="text-[11.5px] text-red-400 mt-1">Las contraseñas no coinciden.</p>
                            )}
                          </DarkField>

                          <div className="col-span-2">
                            <p className="text-[11.5px] text-white/40 -mt-1">
                              <span className="text-accent-400">*</span> Campos obligatorios
                            </p>
                          </div>

                          <div className="col-span-2">
                            <Button
                              type="button"
                              variant="primary"
                              fullWidth
                              disabled={!step1Valid}
                              onClick={() => setSignupStep(2)}
                              className={SUBMIT_BTN}
                            >
                              Continuar →
                            </Button>
                          </div>

                          <div className="col-span-2">
                            <SsoDivider />
                            <SsoButtons onGoogleClick={() => handleGoogleLogin()} />
                          </div>
                        </div>
                      ) : (
                        <form onSubmit={handleSignup} className="space-y-3.5" noValidate>
                          <p className="text-[11.5px] text-white/50 mb-4">Paso 2 de 2 — Datos de perfil</p>

                          <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
                            <DarkField label="Teléfono">
                              <Input
                                type="tel"
                                placeholder="+57 300 000 0000"
                                value={phone}
                                onChange={(e) => setPhone(e.target.value)}
                                autoComplete="tel"
                                className={DARK_INPUT}
                              />
                            </DarkField>

                            <DarkField label="Documento de identidad">
                              <Input
                                type="text"
                                placeholder="CC, NIT, Pasaporte…"
                                value={documento}
                                onChange={(e) => setDocumento(e.target.value)}
                                className={DARK_INPUT}
                              />
                            </DarkField>

                            <DarkField label="Cargo">
                              <Input
                                type="text"
                                placeholder="Administrador, Capataz…"
                                value={cargo}
                                onChange={(e) => setCargo(e.target.value)}
                                className={DARK_INPUT}
                              />
                            </DarkField>

                            <DarkField label="Dirección">
                              <Input
                                type="text"
                                placeholder="Vereda El Progreso, km 3"
                                value={direccion}
                                onChange={(e) => setDireccion(e.target.value)}
                                className={DARK_INPUT}
                              />
                            </DarkField>

                            <div className="col-span-2">
                              <DarkField label="Código de licencia" required={false}>
                                <Input
                                  type="text"
                                  placeholder="Opcional — si ya compraste un plan"
                                  value={licenseCode}
                                  onChange={(e) => setLicenseCode(e.target.value.toUpperCase())}
                                  className={DARK_INPUT}
                                />
                                <p className="text-[11.5px] text-white/45 mt-1">
                                  Sin código comenzás con 30 días de prueba gratis en el plan Semilla.
                                </p>
                              </DarkField>
                            </div>

                            <div className="col-span-2">
                              <Checkbox
                                checked={signupAcceptTerms}
                                onCheckedChange={setSignupAcceptTerms}
                                label={<TermsLabel />}
                              />
                            </div>
                          </div>

                          <p className="text-[11.5px] text-white/40 -mt-1">
                            <span className="text-accent-400">*</span> Campos obligatorios
                          </p>

                          <Button
                            type="submit"
                            variant="primary"
                            fullWidth
                            loading={signupLoading}
                            disabled={!step2Valid || !signupAcceptTerms || signupLoading}
                            className={SUBMIT_BTN}
                          >
                            Crear mi cuenta
                          </Button>

                          <button
                            type="button"
                            onClick={() => setSignupStep(1)}
                            className="text-[13px] text-white/60 hover:text-white mt-4 w-full text-center cursor-pointer"
                          >
                            ← Volver al paso anterior
                          </button>
                        </form>
                      )}

                      <p className="mt-[22px] text-[13px] text-white/55 text-center">
                        ¿Ya tienes cuenta?{" "}
                        <button
                          type="button"
                          onClick={() => setTab("login")}
                          className="text-white/80 font-medium hover:text-white transition-colors cursor-pointer"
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
        <footer className="relative z-10 flex justify-between items-center text-background/55 text-xs pt-6 border-t border-white/10 flex-shrink-0">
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
              href="https://terracoreapp.co/soporte/"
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
            src="https://images.unsplash.com/photo-1500595046743-cd271d694d30?w=900&q=80"
            caption="pasto al amanecer"
            className="col-start-1 row-start-1 row-end-3"
          />
          <MosaicTile
            src="https://images.unsplash.com/photo-1546445317-29f4545e9d53?w=600&q=80"
            caption="ganado · lote a-204"
            className="col-start-2 row-start-1"
          />
          <MosaicTile
            src="https://images.unsplash.com/photo-1464226184884-fa280b87c399?w=900&q=80"
            caption="vacas lecheras"
            className="col-start-3 row-start-1 row-end-3"
          />
          <MosaicTile
            src="https://images.unsplash.com/photo-1602867741746-6df80f40b3f6?w=600&q=80"
            caption="silos · almacenamiento"
            className="col-start-2 row-start-2"
          />
          <MosaicTile
            src="https://images.unsplash.com/photo-1625246333195-78d9c38ad449?w=900&q=80"
            caption="drone · cuadrículas de cultivo"
            className="col-start-2 col-end-4 row-start-3"
          />
        </div>

        {/* Floating badges */}
        <StatBadge
          position="top-[46px] right-[46px] min-w-[200px]"
          label="Lote A-204 · monitoreado"
          value={
            <>
              98.4
              <span className="text-[13px] text-background/62 font-normal">
                {" "}
                % salud
              </span>
            </>
          }
          sub="+1.2 vs. semana pasada"
        />
        <StatBadge
          position="bottom-[34%] left-8 min-w-[210px]"
          label="Animales gestionados"
          value="+12,408"
          sub="340+ fincas activas en la red"
        />
        <StatBadge
          position="bottom-[34px] right-[34px] min-w-[230px]"
          label="Producción · día actual"
          value={
            <>
              2,184
              <span className="text-[13px] text-background/62 font-normal">
                {" "}
                L
              </span>
            </>
          }
          sub="leche · 24 hr · cierre 06:00"
        />

        {/* Quote */}
        <div className="absolute left-[30px] bottom-7 z-[4] max-w-[340px] font-sans italic font-normal text-[22px] leading-[1.3] text-background">
          "El campo no espera.
          <br />
          Tu información tampoco."
          <span className="block mt-2.5 font-mono text-[10.5px] tracking-[0.16em] text-background/55 not-italic uppercase">
            — TerraCore · campo inteligente
          </span>
        </div>
      </aside>
    </div>
  );
}
