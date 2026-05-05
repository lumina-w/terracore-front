import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  MailCheck,
} from "lucide-react";
import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import { ForgotPasswordForm } from "@/features/auth/forgot-password-form";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { InputGroup } from "@/components/molecules/input-group";
import { Segment, Segmented } from "@/components/molecules/segmented";
import { useAuth } from "@/context/auth-context";
import {
  AuthError,
  confirmEmail,
  googleLoginUser,
  loginUser,
  registerUser,
} from "@/services/auth";
import { GoogleLogin } from "@react-oauth/google";

function useCountUp(target: number, duration = 1400) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let rafId: number;
    let startTime: number | null = null;
    const tick = (ts: number) => {
      if (!startTime) startTime = ts;
      const progress = Math.min((ts - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setCount(Math.round(eased * target));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, duration]);
  return count;
}

function BrandLogo() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="w-9 h-9 rounded-full overflow-hidden ring-1 ring-accent/40 flex-shrink-0">
        <img
          src="/logo.png"
          alt="TerraCore"
          className="h-full w-full object-cover"
        />
      </div>
      <div>
        <p className="text-white font-semibold text-sm leading-tight tracking-tight">
          TerraCore
        </p>
        <p className="text-white/50 text-[10px] font-medium tracking-[0.08em] uppercase leading-tight">
          Campo inteligente
        </p>
      </div>
    </div>
  );
}

function StatItem({
  target,
  prefix = "",
  suffix = "",
  label,
}: {
  target: number;
  prefix?: string;
  suffix?: string;
  label: string;
}) {
  const count = useCountUp(target);
  return (
    <div>
      <p className="text-accent font-bold text-2xl leading-none tabular-nums">
        {prefix}
        {count}
        {suffix}
      </p>
      <p className="text-white/50 text-xs mt-1">{label}</p>
    </div>
  );
}

const Divider = () => (
  <div className="flex items-center gap-3 my-5">
    <div className="flex-1 h-px bg-border" />
    <span className="text-[11px] font-semibold tracking-[0.08em] uppercase text-muted-foreground">
      O con tu correo
    </span>
    <div className="flex-1 h-px bg-border" />
  </div>
);

const TermsLabel = () => (
  <>
    Acepto los{" "}
    <a
      href="#"
      className="text-accent hover:text-accent-hover transition-colors"
      onClick={(e) => e.stopPropagation()}
    >
      Términos
    </a>{" "}
    y la{" "}
    <a
      href="#"
      className="text-accent hover:text-accent-hover transition-colors"
      onClick={(e) => e.stopPropagation()}
    >
      Política de privacidad
    </a>
  </>
);

const PASSWORD_HINT =
  "Mínimo 8 caracteres, incluye letras y al menos un número.";

function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-md border border-destructive/30 bg-destructive/8 px-3.5 py-3 text-sm text-destructive mb-4">
      <AlertCircle size={15} strokeWidth={2} className="mt-0.5 flex-shrink-0" />
      <span>{message}</span>
    </div>
  );
}

function SuccessBanner({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-md border border-green-500/30 bg-green-500/8 px-3.5 py-3 text-sm text-green-700 dark:text-green-400 mb-4">
      <CheckCircle2
        size={15}
        strokeWidth={2}
        className="mt-0.5 flex-shrink-0"
      />
      <span>{message}</span>
    </div>
  );
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<"login" | "signup">("login");

  // Login
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginSuccess, setLoginSuccess] = useState<string | null>(null);

  // Signup
  const [fullName, setFullName] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [signupShowPassword, setSignupShowPassword] = useState(false);
  const [signupAcceptTerms, setSignupAcceptTerms] = useState(false);
  const [signupLoading, setSignupLoading] = useState(false);
  const [signupError, setSignupError] = useState<string | null>(null);

  // Google
  const [googleError, setGoogleError] = useState<string | null>(null);

  // Email confirmation
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false);
  const [confirmationEmail, setConfirmationEmail] = useState("");
  const [confirmCode, setConfirmCode] = useState("");
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  // Forgot password
  const [forgotPassword, setForgotPassword] = useState(false);

  useEffect(() => {
    const flag = sessionStorage.getItem("resetSuccess");
    if (flag) {
      setLoginSuccess("Contraseña actualizada. Inicia sesión para continuar.");
      sessionStorage.removeItem("resetSuccess");
    }
  }, []);

  const handleGoogleLogin = async (idToken: string) => {
    setGoogleError(null);
    try {
      const { access, refresh } = await googleLoginUser(idToken);
      login(access, refresh);
      navigate("/dashboard");
    } catch (err) {
      setGoogleError(
        err instanceof AuthError
          ? err.message
          : "Error al iniciar sesión con Google.",
      );
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginSuccess(null);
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
      await registerUser(fullName, signupEmail, signupPassword);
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
      await confirmEmail(confirmCode);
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

  return (
    <div className="min-h-screen flex font-sans">
      {/* ── Left panel ─────────────────────────────────── */}
      <div
        className="hidden lg:flex w-[54%] flex-col justify-between p-12 relative overflow-hidden"
        style={{
          background:
            "linear-gradient(145deg, #0D2A1F 0%, #1B4332 55%, #285A44 100%)",
        }}
      >
        <BrandLogo />

        <div className="space-y-5 max-w-md">
          <span className="inline-flex items-center rounded-full bg-accent/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-accent">
            Plataforma agrícola inteligente
          </span>
          <h1
            className="text-white font-bold leading-[1.1]"
            style={{ fontSize: "2.6rem", letterSpacing: "-0.02em" }}
          >
            Gestión inteligente
            <br />
            <span className="text-accent">para tu finca.</span>
          </h1>
          <p className="text-white/60 text-[15px] leading-relaxed">
            Controla inventario, producción y salud animal en una sola
            plataforma diseñada para el campo moderno.
          </p>
        </div>

        <div>
          <div className="h-px bg-white/10 mb-6" />
          <div className="flex gap-10">
            <StatItem
              target={12}
              prefix="+"
              suffix="K"
              label="Animales gestionados"
            />
            <StatItem target={340} suffix="+" label="Fincas activas" />
            <StatItem target={98} suffix="%" label="Satisfacción" />
          </div>
        </div>
      </div>

      {/* ── Right panel ────────────────────────────────── */}
      <div className="flex-1 flex items-center justify-center bg-background p-6 lg:p-12">
        <div className="w-full max-w-[380px]">
          {awaitingConfirmation ? (
            <div key="confirm" className="animate-tc-fade-up">

              <div className="mb-6 text-center">
                <div className="w-12 h-12 rounded-full bg-accent/15 flex items-center justify-center mx-auto mb-4">
                  <MailCheck size={22} className="text-accent" />
                </div>
                <h2 className="text-xl font-semibold text-foreground leading-snug mb-1">
                  Confirma tu correo
                </h2>
                <p className="text-sm text-muted-foreground">
                  Ingresa el código que enviamos a{" "}
                  <span className="font-medium text-foreground">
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
                <InputGroup label="Código de confirmación">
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
                  />
                </InputGroup>

                <Button
                  type="submit"
                  variant="primary"
                  fullWidth
                  loading={confirmLoading}
                  disabled={confirmCode.length !== 6}
                  className="mt-2"
                >
                  Confirmar
                </Button>
              </form>

              <button
                type="button"
                className="mt-5 w-full text-sm text-center text-muted-foreground hover:text-foreground transition-colors"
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
            <ForgotPasswordForm onBack={() => setForgotPassword(false)} />
          ) : (
            <>
              <Segmented
                value={tab}
                onValueChange={(v) => setTab(v as "login" | "signup")}
                fullWidth
                ariaLabel="Modo de acceso"
                className="mb-8"
              >
                <Segment value="login">Iniciar sesión</Segment>
                <Segment value="signup">Crear cuenta</Segment>
              </Segmented>

              <div key={tab} className="animate-tc-fade-up">
                {tab === "login" ? (
                  <>
                    <div className="mb-6">
                      <h2 className="text-xl font-semibold text-foreground leading-snug mb-1">
                        Bienvenido de vuelta
                      </h2>
                      <p className="text-sm text-muted-foreground">
                        Ingresa tus credenciales para continuar.
                      </p>
                    </div>

                    {googleError && <ErrorBanner message={googleError} />}
                    <div className="flex justify-center">
                      <GoogleLogin
                        onSuccess={(cr) => {
                          if (cr.credential) handleGoogleLogin(cr.credential);
                        }}
                        onError={() =>
                          setGoogleError("Error al iniciar sesión con Google.")
                        }
                        width="380"
                      />
                    </div>

                    <Divider />

                    <form
                      onSubmit={handleLogin}
                      className="space-y-4"
                      noValidate
                    >
                      {loginSuccess && <SuccessBanner message={loginSuccess} />}
                      {loginError && <ErrorBanner message={loginError} />}
                      <InputGroup label="Correo electrónico">
                        <Input
                          type="email"
                          placeholder="tu@finca.com"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          autoComplete="email"
                        />
                      </InputGroup>

                      <InputGroup label="Contraseña" helper={PASSWORD_HINT}>
                        <Input
                          type={showPassword ? "text" : "password"}
                          placeholder="••••••••"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          autoComplete="current-password"
                          iconRight={
                            <button
                              type="button"
                              onClick={() => setShowPassword((v) => !v)}
                              aria-label={
                                showPassword
                                  ? "Ocultar contraseña"
                                  : "Mostrar contraseña"
                              }
                              className="hover:text-foreground transition-colors"
                            >
                              {showPassword ? (
                                <EyeOff size={16} strokeWidth={1.75} />
                              ) : (
                                <Eye size={16} strokeWidth={1.75} />
                              )}
                            </button>
                          }
                        />
                      </InputGroup>

                      <div className="flex items-center justify-between gap-4">
                        <Checkbox
                          checked={rememberMe}
                          onCheckedChange={setRememberMe}
                          label="Recordarme"
                        />
                        <button
                          type="button"
                          onClick={() => setForgotPassword(true)}
                          className="text-sm text-accent hover:text-accent-hover transition-colors flex-shrink-0"
                        >
                          ¿Olvidaste tu contraseña?
                        </button>
                      </div>

                      <Checkbox
                        checked={acceptTerms}
                        onCheckedChange={setAcceptTerms}
                        label={<TermsLabel />}
                      />

                      <Button
                        type="submit"
                        variant="primary"
                        fullWidth
                        loading={loginLoading}
                        disabled={!acceptTerms}
                        className="mt-2"
                      >
                        Entrar
                      </Button>
                    </form>
                  </>
                ) : (
                  <>
                    <div className="mb-6">
                      <h2 className="text-xl font-semibold text-foreground leading-snug mb-1">
                        Crea tu cuenta
                      </h2>
                      <p className="text-sm text-muted-foreground">
                        Comienza gratis. Sin tarjeta de crédito.
                      </p>
                    </div>

                    {googleError && <ErrorBanner message={googleError} />}
                    <div className="flex justify-center">
                      <GoogleLogin
                        onSuccess={(cr) => {
                          if (cr.credential) handleGoogleLogin(cr.credential);
                        }}
                        onError={() =>
                          setGoogleError("Error al iniciar sesión con Google.")
                        }
                        width="380"
                      />
                    </div>

                    <Divider />

                    <form
                      onSubmit={handleSignup}
                      className="space-y-4"
                      noValidate
                    >
                      {signupError && <ErrorBanner message={signupError} />}
                      <InputGroup label="Nombre completo">
                        <Input
                          type="text"
                          placeholder="Ana Martínez"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          autoComplete="name"
                        />
                      </InputGroup>

                      <InputGroup label="Correo electrónico">
                        <Input
                          type="email"
                          placeholder="tu@finca.com"
                          value={signupEmail}
                          onChange={(e) => setSignupEmail(e.target.value)}
                          autoComplete="email"
                        />
                      </InputGroup>

                      <InputGroup label="Contraseña" helper={PASSWORD_HINT}>
                        <Input
                          type={signupShowPassword ? "text" : "password"}
                          placeholder="••••••••"
                          value={signupPassword}
                          onChange={(e) => setSignupPassword(e.target.value)}
                          autoComplete="new-password"
                          iconRight={
                            <button
                              type="button"
                              onClick={() => setSignupShowPassword((v) => !v)}
                              aria-label={
                                signupShowPassword
                                  ? "Ocultar contraseña"
                                  : "Mostrar contraseña"
                              }
                              className="hover:text-foreground transition-colors"
                            >
                              {signupShowPassword ? (
                                <EyeOff size={16} strokeWidth={1.75} />
                              ) : (
                                <Eye size={16} strokeWidth={1.75} />
                              )}
                            </button>
                          }
                        />
                      </InputGroup>

                      <Checkbox
                        checked={signupAcceptTerms}
                        onCheckedChange={setSignupAcceptTerms}
                        label={<TermsLabel />}
                      />

                      <Button
                        type="submit"
                        variant="primary"
                        fullWidth
                        loading={signupLoading}
                        disabled={!signupAcceptTerms}
                        className="mt-2"
                      >
                        Crear cuenta
                      </Button>
                    </form>
                  </>
                )}
              </div>
            </>
          )}

          <p className="mt-8 text-center text-xs text-muted-foreground">
            © 2026 TerraCore
            {" · "}
            <a
              href="#"
              className="text-accent hover:text-accent-hover transition-colors"
            >
              Volver al inicio
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}
