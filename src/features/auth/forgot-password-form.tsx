import { AlertCircle, Mail, MailCheck } from "lucide-react";
import React, { useState } from "react";

import { InputGroup } from "@/components/molecules/input-group";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AuthError, forgotPasswordUser } from "@/services/auth";

function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-md border border-destructive/30 bg-destructive/8 px-3.5 py-3 text-sm text-destructive mb-4">
      <AlertCircle size={15} strokeWidth={2} className="mt-0.5 flex-shrink-0" />
      <span>{message}</span>
    </div>
  );
}

interface Props {
  onBack: () => void;
}

export function ForgotPasswordForm({ onBack }: Props) {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await forgotPasswordUser(email);
      setSuccess(true);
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

  if (success) {
    return (
      <div key="forgot-success" className="animate-tc-fade-up">
        <div className="mb-6 text-center">
          <div className="w-12 h-12 rounded-full bg-accent/15 flex items-center justify-center mx-auto mb-4">
            <MailCheck size={22} className="text-accent" />
          </div>
          <h2 className="text-xl font-semibold text-foreground leading-snug mb-1">
            Revisa tu correo
          </h2>
          <p className="text-sm text-muted-foreground">
            Si <span className="font-medium text-foreground">{email}</span> está
            registrado, recibirás un enlace para restablecer tu contraseña.
          </p>
        </div>
        <button
          type="button"
          className="text-[13px] font-medium flex-shrink-0 text-accent hover:text-accent-400 hover:scale-[1.03] transition-all duration-150 cursor-pointer w-full"
          onClick={onBack}
        >
          Volver al inicio de sesión
        </button>
      </div>
    );
  }

  return (
    <div key="forgot-form" className="animate-tc-fade-up">
      <div className="mb-6 text-center">
        <div className="w-12 h-12 rounded-full bg-accent/15 flex items-center justify-center mx-auto mb-4">
          <Mail size={22} className="text-accent" />
        </div>
        <h2 className="text-xl font-semibold text-foreground leading-snug mb-1">
          ¿Olvidaste tu contraseña?
        </h2>
        <p className="text-sm text-muted-foreground">
          Ingresa tu correo y te enviaremos un enlace para restablecerla.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && <ErrorBanner message={error} />}
        <InputGroup label="Correo electrónico">
          <Input
            type="email"
            placeholder="tu@finca.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
        </InputGroup>

        <Button
          type="submit"
          variant="primary"
          fullWidth
          loading={loading}
          disabled={!email.trim()}
          className="mt-2"
        >
          Enviar enlace
        </Button>
      </form>

      <button
        type="button"
        className="text-[13px] font-medium flex-shrink-0 text-accent hover:text-accent-400 hover:scale-[1.03] transition-all duration-150 cursor-pointer w-full mt-5"
        onClick={onBack}
      >
        Volver al inicio de sesión
      </button>
    </div>
  );
}
