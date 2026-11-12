// Tarjetas de prueba Wompi sandbox:
// Visa aprobada:       4242 4242 4242 4242
// Mastercard aprobada: 5254 1336 0524 1069
// Visa declinada:      4111 1111 1111 1111
// CVV: cualquier 3 dígitos · Vencimiento: cualquier fecha futura
import { useConnectionGuard } from '@/hooks/useConnectionGuard'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Icon } from '@/components/ui/icon'
import { Notice } from '@/components/molecules/notice'
import { fetchAcceptanceTokens, tokenizeCard, type AcceptanceTokens } from '@/lib/wompi'
import { fetchWithAuth } from '@/services/auth'

interface Props {
  onSuccess: () => void
  onCancel?: () => void
}

/**
 * The two documents of Wompi the payer has to accept before the card is saved
 * (terms and conditions, and the authorization to process personal data). The
 * tokens that prove it travel to the backend with the card token: without them
 * Wompi does not create the payment source the monthly charge uses.
 */
type Acceptance =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; tokens: AcceptanceTokens; loadedAt: number }

/**
 * The acceptance tokens are presigned and expire (the example in Wompi's
 * documentation lasts one hour). A form left open longer than this asks for
 * fresh ones right before sending.
 */
export const ACCEPTANCE_MAX_AGE_MS = 30 * 60 * 1000

const DOCUMENT_LINK = 'font-semibold text-primary underline-offset-2 hover:underline'

function sameDocuments(a: AcceptanceTokens, b: AcceptanceTokens): boolean {
  return (
    a.terms.permalink === b.terms.permalink && a.personalData.permalink === b.personalData.permalink
  )
}

/**
 * The link sits inside the checkbox label, so the name of the checkbox says
 * which document it accepts. Opening it does not tick the box: a label does
 * nothing for a click on interactive content inside it (HTML spec, and what
 * Chromium, Firefox and WebKit do). jsdom does forward that click, so no test
 * can assert it.
 */
function DocumentLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={DOCUMENT_LINK}>
      {children}
    </a>
  )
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
  const [loadingStep, setLoadingStep] = useState<'documents' | 'wompi' | 'backend' | null>(null)
  const [acceptance, setAcceptance] = useState<Acceptance>({ status: 'loading' })
  const [acceptedTerms, setAcceptedTerms] = useState(false)
  const [acceptedPersonalData, setAcceptedPersonalData] = useState(false)

  const loadAcceptance = useCallback(async () => {
    try {
      const tokens = await fetchAcceptanceTokens()
      setAcceptance({ status: 'ready', tokens, loadedAt: Date.now() })
    } catch {
      setAcceptance({ status: 'error' })
    }
  }, [])

  useEffect(() => {
    void loadAcceptance()
  }, [loadAcceptance])

  function retryAcceptance() {
    // Wompi needs the network: without it the notice opens instead of a retry.
    if (blockedOffline()) return
    setAcceptance({ status: 'loading' })
    void loadAcceptance()
  }

  // Both documents accepted, with their tokens on hand: what saving needs.
  const canSave = acceptance.status === 'ready' && acceptedTerms && acceptedPersonalData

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
    if (acceptance.status !== 'ready' || !acceptedTerms || !acceptedPersonalData) {
      setError('Debes aceptar los dos documentos de Wompi para guardar tu tarjeta.')
      return
    }
    const validationError = validate()
    if (validationError) {
      setError(validationError)
      return
    }

    const [mm, yy] = expiry.split('/')
    try {
      let tokens = acceptance.tokens
      if (Date.now() - acceptance.loadedAt > ACCEPTANCE_MAX_AGE_MS) {
        // The tokens on hand may have expired. Fresh ones stand for the same
        // acceptance only while they point at the same two documents.
        setLoadingStep('documents')
        const fresh = await fetchAcceptanceTokens()
        setAcceptance({ status: 'ready', tokens: fresh, loadedAt: Date.now() })
        if (!sameDocuments(fresh, tokens)) {
          setAcceptedTerms(false)
          setAcceptedPersonalData(false)
          setError('Wompi actualizó sus documentos. Revísalos y acéptalos de nuevo para continuar.')
          return
        }
        tokens = fresh
      }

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
          acceptance_token: tokens.terms.token,
          accept_personal_auth: tokens.personalData.token,
        }),
      })

      if (!res.ok) {
        // This attempt may have spent the acceptance tokens: the next one asks
        // for fresh ones before sending.
        setAcceptance((current) =>
          current.status === 'ready' ? { ...current, loadedAt: 0 } : current,
        )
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

      <div className="flex flex-col gap-3 rounded-xl border border-border p-3.5">
        <div className="flex flex-col gap-0.5">
          <p className="text-sm font-semibold text-foreground">Documentos de Wompi</p>
          <p className="text-xs text-muted-foreground">
            Wompi procesa tus pagos. Para guardar la tarjeta debes leer y aceptar sus dos
            documentos.
          </p>
        </div>

        {acceptance.status === 'loading' && (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <Icon name="loader-2" size={14} className="shrink-0 animate-spin" />
            Cargando los documentos...
          </p>
        )}

        {acceptance.status === 'error' && (
          <>
            <Notice
              tone="error"
              icon={<Icon name="triangle-alert" size={14} className="shrink-0" />}
            >
              No pudimos cargar los documentos de Wompi. Sin ellos no puedes guardar la tarjeta.
            </Notice>
            <Button
              type="button"
              variant="secondary"
              className="self-start"
              iconLeft={<Icon name="refresh-cw" size={14} />}
              onClick={retryAcceptance}
            >
              Reintentar
            </Button>
          </>
        )}

        {acceptance.status === 'ready' && (
          <>
            <Checkbox
              checked={acceptedTerms}
              onCheckedChange={setAcceptedTerms}
              disabled={loadingStep !== null}
              label={
                <>
                  He leído y acepto los{' '}
                  <DocumentLink href={acceptance.tokens.terms.permalink}>
                    términos y condiciones de Wompi
                  </DocumentLink>
                  .
                </>
              }
            />
            <Checkbox
              checked={acceptedPersonalData}
              onCheckedChange={setAcceptedPersonalData}
              disabled={loadingStep !== null}
              label={
                <>
                  He leído y acepto la{' '}
                  <DocumentLink href={acceptance.tokens.personalData.permalink}>
                    autorización para el tratamiento de mis datos personales
                  </DocumentLink>
                  .
                </>
              }
            />
          </>
        )}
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
          disabled={!canSave}
          iconLeft={<Icon name="save" size={16} />}
        >
          {loadingStep === 'documents'
            ? 'Actualizando documentos...'
            : loadingStep === 'wompi'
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
