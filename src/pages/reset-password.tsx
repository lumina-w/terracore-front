import { AlertCircle, Check, Eye, EyeOff, KeyRound } from "lucide-react";
import React, { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { InputGroup } from "@/components/molecules/input-group";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AuthError, resetPassword } from "@/services/auth";

function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-md border border-destructive/30 bg-destructive/8 px-3.5 py-3 text-sm text-destructive mb-4">
      <AlertCircle size={15} strokeWidth={2} className="mt-0.5 flex-shrink-0" />
      <span>{message}</span>
    </div>
  );
}

const PASSWORD_HINT = "Mínimo 8 caracteres, incluye letras y al menos un número.";

function validatePassword(value: string) {
  return (
    value.length >= 8 &&
    /[A-Za-z]/.test(value) &&
    /\d/.test(value)
  );
}

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") ?? "";

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const passwordValid = validatePassword(newPassword);
  const passwordsMatch = confirmPassword.length > 0 && newPassword === confirmPassword;
  const passwordsMismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;
  const canSubmit = !!token && passwordValid && passwordsMatch;

  const confirmHelper = passwordsMatch
    ? <span className="inline-flex items-center gap-1 text-green-600 dark:text-green-400"><Check size={12} />Las contraseñas coinciden</span>
    : undefined;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await resetPassword(token, newPassword);
      sessionStorage.setItem("resetSuccess", "true");
      navigate("/iniciar-sesion");
    } catch (err) {
      setError(
        err instanceof AuthError
          ? err.message
          : "Error inesperado. Intenta de nuevo.",
      );
    } finally {
      setLoading(false);
    }
  };

  if (!token) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-6">
        <div className="w-full max-w-[380px]">
          <div className="text-center mb-6">
            <div className="w-12 h-12 rounded-full bg-destructive/10 flex items-center justify-center mx-auto mb-4">
              <AlertCircle size={22} className="text-destructive" />
            </div>
            <h2 className="text-xl font-semibold text-foreground leading-snug mb-1">
              Enlace inválido
            </h2>
            <p className="text-sm text-muted-foreground">
              Este enlace no es válido o ha expirado. Solicita uno nuevo desde
              la pantalla de inicio de sesión.
            </p>
          </div>
          <Button variant="secondary" fullWidth onClick={() => navigate("/iniciar-sesion")}>
            Volver al inicio de sesión
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-6">
      <div className="w-full max-w-[380px]">
        <div className="mb-6 text-center">
          <div className="w-12 h-12 rounded-full bg-accent/15 flex items-center justify-center mx-auto mb-4">
            <KeyRound size={22} className="text-accent" />
          </div>
          <h2 className="text-xl font-semibold text-foreground leading-snug mb-1">
            Nueva contraseña
          </h2>
          <p className="text-sm text-muted-foreground">
            Crea una contraseña segura para tu cuenta.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {error && <ErrorBanner message={error} />}

          <InputGroup label="Nueva contraseña" helper={PASSWORD_HINT}>
            <Input
              type={showNew ? "text" : "password"}
              placeholder="••••••••"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              iconRight={
                <button
                  type="button"
                  onClick={() => setShowNew((v) => !v)}
                  aria-label={
                    showNew ? "Ocultar contraseña" : "Mostrar contraseña"
                  }
                  className="hover:text-foreground transition-colors"
                >
                  {showNew ? (
                    <EyeOff size={16} strokeWidth={1.75} />
                  ) : (
                    <Eye size={16} strokeWidth={1.75} />
                  )}
                </button>
              }
            />
          </InputGroup>

          <InputGroup
            label="Confirmar contraseña"
            helper={confirmHelper}
            error={passwordsMismatch ? "No coinciden" : undefined}
          >
            <Input
              type={showConfirm ? "text" : "password"}
              placeholder="••••••••"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              iconRight={
                <button
                  type="button"
                  onClick={() => setShowConfirm((v) => !v)}
                  aria-label={
                    showConfirm ? "Ocultar contraseña" : "Mostrar contraseña"
                  }
                  className="hover:text-foreground transition-colors"
                >
                  {showConfirm ? (
                    <EyeOff size={16} strokeWidth={1.75} />
                  ) : (
                    <Eye size={16} strokeWidth={1.75} />
                  )}
                </button>
              }
            />
          </InputGroup>

          <Button
            type="submit"
            variant="primary"
            fullWidth
            loading={loading}
            disabled={!canSubmit}
            className="mt-2"
          >
            Restablecer contraseña
          </Button>
        </form>

        <p className="mt-8 text-center text-xs text-muted-foreground">
          © 2026 TerraCore
          {" · "}
          <a
            href="/#/iniciar-sesion"
            className="text-[13px] font-medium flex-shrink-0 text-accent hover:text-accent-400 hover:scale-[1.03] transition-all duration-150 cursor-pointer"
          >
            Volver al inicio
          </a>
        </p>
      </div>
    </div>
  );
}
