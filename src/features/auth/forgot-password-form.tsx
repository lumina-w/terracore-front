import { AlertCircle, ArrowLeft, Mail, MailCheck, Send } from 'lucide-react'
import React, { useState } from 'react'

import { InputGroup } from '@/components/molecules/input-group'
import { Notice } from '@/components/molecules/notice'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { TextAction } from '@/components/ui/text-action'
import { CARD_BUTTON_CLASS, CARD_INPUT_CLASS } from '@/features/auth/password-parts'
import { AuthError, forgotPasswordUser } from '@/services/auth'

interface Props {
  onBack: () => void
}

export function ForgotPasswordForm({ onBack }: Props) {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      await forgotPasswordUser(email)
      setSuccess(true)
    } catch (err) {
      setError(err instanceof AuthError ? err.message : 'Error inesperado. Intenta de nuevo.')
    } finally {
      setLoading(false)
    }
  }

  if (success) {
    return (
      <div key="forgot-success" className="animate-tc-fade-up">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-xl bg-primary-50 text-primary">
            <MailCheck size={22} />
          </div>
          <h2 className="text-2xl font-bold text-foreground leading-snug mb-1">Revisa tu correo</h2>
          <p className="text-sm text-muted-foreground">
            Si <span className="font-semibold text-foreground">{email}</span> está registrado,
            recibirás un enlace para restablecer tu contraseña.
          </p>
        </div>
        <Button
          variant="secondary"
          size="lg"
          fullWidth
          iconLeft={<ArrowLeft size={16} />}
          className={CARD_BUTTON_CLASS}
          onClick={onBack}
        >
          Volver al inicio de sesión
        </Button>
      </div>
    )
  }

  return (
    <div key="forgot-form" className="animate-tc-fade-up">
      <div className="mb-6 text-center">
        <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-xl bg-primary-50 text-primary">
          <Mail size={22} />
        </div>
        <h2 className="text-2xl font-bold text-foreground leading-snug mb-1">
          ¿Olvidaste tu contraseña?
        </h2>
        <p className="text-sm text-muted-foreground">
          Ingresa tu correo y te enviaremos un enlace para restablecerla.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && (
          <Notice tone="error" icon={<AlertCircle size={16} className="shrink-0" />}>
            {error}
          </Notice>
        )}
        <InputGroup label="Correo electrónico" size="lg">
          <Input
            type="email"
            placeholder="tu@finca.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            iconLeft={<Mail size={16} />}
            className={CARD_INPUT_CLASS}
          />
        </InputGroup>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          fullWidth
          loading={loading}
          disabled={!email.trim()}
          iconLeft={<Send size={16} />}
          className={CARD_BUTTON_CLASS}
        >
          Enviar enlace
        </Button>
      </form>

      <div className="mt-5 flex justify-center">
        <TextAction onClick={onBack} icon={<ArrowLeft size={14} />}>
          Volver al inicio de sesión
        </TextAction>
      </div>
    </div>
  )
}
