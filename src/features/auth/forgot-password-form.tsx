import { ArrowLeft, Mail, MailCheck, Send } from 'lucide-react'
import React, { useState } from 'react'

import { InputGroup } from '@/components/molecules/input-group'
import { Notice } from '@/components/molecules/notice'
import { Emphasis, ScreenHeader } from '@/components/molecules/screen-header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { TextAction } from '@/components/ui/text-action'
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
        <ScreenHeader
          align="center"
          icon={<MailCheck size={22} />}
          title="Revisa tu correo"
          subtitle={
            <>
              Si <Emphasis>{email}</Emphasis> está registrado, recibirás un enlace para restablecer
              tu contraseña.
            </>
          }
        />
        <Button
          variant="outline"
          size="lg"
          fullWidth
          iconLeft={<ArrowLeft size={16} />}
          onClick={onBack}
        >
          Volver al inicio de sesión
        </Button>
      </div>
    )
  }

  return (
    <div key="forgot-form" className="animate-tc-fade-up">
      <ScreenHeader
        align="center"
        icon={<Mail size={22} />}
        title="¿Olvidaste tu contraseña?"
        subtitle="Ingresa tu correo y te enviaremos un enlace para restablecerla."
      />

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && <Notice tone="error">{error}</Notice>}
        <InputGroup label="Correo electrónico" required size="lg">
          <Input
            type="email"
            placeholder="tu@finca.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            iconLeft={<Mail size={16} />}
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
