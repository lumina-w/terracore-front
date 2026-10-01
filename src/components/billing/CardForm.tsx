// Tarjetas de prueba Wompi sandbox:
// Visa aprobada:       4242 4242 4242 4242
// Mastercard aprobada: 5254 1336 0524 1069
// Visa declinada:      4111 1111 1111 1111
// CVV: cualquier 3 dígitos · Vencimiento: cualquier fecha futura
import { useConnectionGuard } from '@/hooks/useConnectionGuard'
import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Notice } from '@/components/molecules/notice'
import { tokenizeCard } from '@/lib/wompi'
import { fetchWithAuth } from '@/services/auth'

interface Props {
  onSuccess: () => void
  onCancel?: () => void
}

function formatCardNumber(raw: string): string {
  return raw
    .replace(/\D/g, '')
    .slice(0, 16)
    .replace(/(.{4})/g, '$1 ')
    .trim()
}

function formatExpiry(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4)
  if (digits.length >= 3) return `${digits.slice(0, 2)}/${digits.slice(2)}`
  return digits
}

export function CardForm({ onSuccess, onCancel }: Props) {
  const [cardNumber, setCardNumber] = useState('')
  const [holder, setHolder] = useState('')
  const [expiry, setExpiry] = useState('')
  const [cvv, setCvv] = useState('')
  const [error, setError] = useState<string | null>(null)
  const { blockedOffline, modal: connectionModal } = useConnectionGuard()
  const [loadingStep, setLoadingStep] = useState<'wompi' | 'backend' | null>(null)

  function validate(): string | null {
    if (cardNumber.replace(/\s/g, '').length !== 16)
      return 'Número de tarjeta debe tener 16 dígitos.'
    if (!holder.trim()) return 'Ingresa el nombre del titular.'
    const parts = expiry.split('/')
    if (parts.length !== 2 || parts[0].length !== 2 || parts[1].length !== 2)
      return 'Fecha de vencimiento inválida. Usa formato MM/AA.'
    const month = parseInt(parts[0], 10)
    if (month < 1 || month > 12) return 'Mes de vencimiento inválido.'
    if (cvv.length < 3) return 'CVV debe tener al menos 3 dígitos.'
    return null
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    // Wompi needs the network: without it the notice opens instead of an error.
    if (blockedOffline()) return
    const validationError = validate()
    if (validationError) {
      setError(validationError)
      return
    }

    const [mm, yy] = expiry.split('/')
    try {
      setLoadingStep('wompi')
      const result = await tokenizeCard({
        number: cardNumber.replace(/\s/g, ''),
        exp_month: mm,
        exp_year: yy,
        cvc: cvv,
        card_holder: holder.trim(),
      })

      setLoadingStep('backend')
      const res = await fetchWithAuth('/api/v1/billing/payment-method/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          wompi_token: result.token,
          last_four: result.last_four,
          card_brand: result.brand,
        }),
      })

      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(
          (body?.detail as string | undefined) ?? 'No se pudo guardar el método de pago.',
        )
      }

      onSuccess()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error inesperado. Intenta de nuevo.')
    } finally {
      setLoadingStep(null)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
      <div>
        <Label htmlFor="card-number">Número de tarjeta</Label>
        <Input
          id="card-number"
          className="h-11 font-mono tracking-[0.04em] max-md:h-12 max-md:rounded-xl"
          value={cardNumber}
          onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
          placeholder="1234 5678 9012 3456"
          maxLength={19}
          inputMode="numeric"
          iconLeft={<Icon name="credit-card" size={15} />}
          autoComplete="cc-number"
        />
      </div>

      <div>
        <Label htmlFor="card-holder">Nombre del titular</Label>
        <Input
          id="card-holder"
          className="h-11 max-md:h-12 max-md:rounded-xl"
          value={holder}
          onChange={(e) => setHolder(e.target.value)}
          placeholder="Como aparece en la tarjeta"
          autoComplete="cc-name"
        />
      </div>

      <div className="grid grid-cols-2 gap-3.5">
        <div>
          <Label htmlFor="card-expiry">Vencimiento</Label>
          <Input
            id="card-expiry"
            className="h-11 max-md:h-12 max-md:rounded-xl"
            value={expiry}
            onChange={(e) => setExpiry(formatExpiry(e.target.value))}
            placeholder="MM/AA"
            maxLength={5}
            inputMode="numeric"
            autoComplete="cc-exp"
          />
        </div>
        <div>
          <Label htmlFor="card-cvv">CVV</Label>
          <Input
            id="card-cvv"
            className="h-11 max-md:h-12 max-md:rounded-xl"
            type="password"
            value={cvv}
            onChange={(e) => setCvv(e.target.value.replace(/\D/g, '').slice(0, 4))}
            placeholder="•••"
            maxLength={4}
            inputMode="numeric"
            autoComplete="cc-csc"
          />
        </div>
      </div>

      {error && (
        <Notice tone="error" icon={<Icon name="triangle-alert" size={14} className="shrink-0" />}>
          {error}
        </Notice>
      )}

      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <Icon name="lock" size={14} className="shrink-0" />
        Los datos se tokenizan con la pasarela de pago; TerraCore no guarda el número.
      </p>

      <div className="flex justify-end gap-2 border-t border-border pt-4 max-md:[&>button]:flex-1">
        {onCancel && (
          <Button
            type="button"
            variant="secondary"
            iconLeft={<Icon name="x" size={16} />}
            onClick={onCancel}
            disabled={loadingStep !== null}
          >
            Cancelar
          </Button>
        )}
        <Button
          type="submit"
          loading={loadingStep !== null}
          iconLeft={<Icon name="save" size={16} />}
        >
          {loadingStep === 'wompi'
            ? 'Verificando tarjeta...'
            : loadingStep === 'backend'
              ? 'Guardando...'
              : 'Guardar tarjeta'}
        </Button>
      </div>
      {connectionModal}
    </form>
  )
}
