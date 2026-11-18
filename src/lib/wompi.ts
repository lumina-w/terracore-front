/**
 * What the browser asks Wompi directly, with the merchant's PUBLIC key only:
 * tokenizing the card and reading the acceptance tokens. Everything that needs
 * the private key (creating the payment source, charging) is done by the
 * backend. Field names and paths follow the Wompi documentation
 * (docs.wompi.co, Colombia, read on 2026-11-12).
 */
const WOMPI_PUBLIC_KEY = import.meta.env.VITE_WOMPI_PUBLIC_KEY as string
const WOMPI_BASE_URL: string =
  // `||`: an empty build arg arrives as "", which `??` would keep.
  (import.meta.env.VITE_WOMPI_BASE_URL as string) || 'https://sandbox.wompi.co/v1'

const NO_CONNECTION = 'Sin conexión. Verifica tu red.'

export interface CardData {
  number: string
  exp_month: string
  exp_year: string
  cvc: string
  card_holder: string
}

export interface TokenResult {
  token: string
  last_four: string
  brand: string
}

/** One of the two documents the payer accepts: its presigned token and its PDF. */
export interface AcceptanceDocument {
  token: string
  permalink: string
}

export interface AcceptanceTokens {
  /** Wompi's terms and conditions: sent as `acceptance_token`. */
  terms: AcceptanceDocument
  /** Authorization to process personal data: sent as `accept_personal_auth`. */
  personalData: AcceptanceDocument
}

/**
 * Wompi's error body: `error.messages` is an object of field → list of messages
 * for a 422 (`INPUT_VALIDATION_ERROR`), and `error.reason` a single text for the
 * other types.
 */
function wompiErrorMessage(body: unknown): string | undefined {
  const error = (body as { error?: unknown } | null)?.error
  if (!error || typeof error !== 'object') return undefined
  const { messages, reason, message } = error as Record<string, unknown>
  if (Array.isArray(messages) && typeof messages[0] === 'string') return messages[0]
  if (messages && typeof messages === 'object') {
    for (const fieldMessages of Object.values(messages)) {
      if (Array.isArray(fieldMessages) && typeof fieldMessages[0] === 'string') {
        return fieldMessages[0]
      }
    }
  }
  if (typeof reason === 'string' && reason) return reason
  if (typeof message === 'string' && message) return message
  return undefined
}

export async function tokenizeCard(card: CardData): Promise<TokenResult> {
  const cleanNumber = card.number.replace(/\s/g, '')

  let res: Response
  try {
    res = await fetch(`${WOMPI_BASE_URL}/tokens/cards`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${WOMPI_PUBLIC_KEY}`,
      },
      body: JSON.stringify({ ...card, number: cleanNumber }),
    })
  } catch {
    throw new Error(NO_CONNECTION)
  }

  const body = await res.json().catch(() => ({}))
  if (res.status !== 201) {
    throw new Error(wompiErrorMessage(body) ?? 'Error al procesar la tarjeta. Verifica los datos.')
  }

  const data = body.data ?? body
  return {
    token: data.id as string,
    last_four: (data.last_four as string | undefined) ?? cleanNumber.slice(-4),
    brand: (data.brand as string | undefined) ?? 'UNKNOWN',
  }
}

/**
 * A document of `GET /merchants/info`, or null when it is not usable. The
 * permalink ends up in an `href`, so only an https URL is accepted.
 */
function readDocument(raw: unknown): AcceptanceDocument | null {
  if (!raw || typeof raw !== 'object') return null
  const { acceptance_token: token, permalink } = raw as Record<string, unknown>
  if (typeof token !== 'string' || !token) return null
  if (typeof permalink !== 'string') return null
  try {
    if (new URL(permalink).protocol !== 'https:') return null
  } catch {
    return null
  }
  return { token, permalink }
}

/**
 * Reads the two presigned acceptance tokens and the link of each document.
 *
 * Asks `GET /merchants/{public_key}` first: a plain GET with no custom header,
 * so the browser sends it without a CORS preflight. The newer
 * `GET /merchants/info` takes the key in an `x-merchant-public-key` header, and
 * Wompi's preflight does not allow that header (its
 * `Access-Control-Allow-Headers` lists only Content-Type, Authorization and the
 * AWS ones, checked on 2026-11-12), so from a browser that call never leaves.
 * It stays as the fallback for when the path endpoint answers 404 or 410
 * (retired), which is the only case where it can help.
 *
 * The payer has to accept both documents on screen before the tokens are sent
 * along with the card: Wompi's terms and conditions (`presigned_acceptance`)
 * and the authorization to process personal data
 * (`presigned_personal_data_auth`, mandatory in Colombia).
 */
export async function fetchAcceptanceTokens(): Promise<AcceptanceTokens> {
  const failed = 'No pudimos cargar los documentos de Wompi. Inténtalo de nuevo.'

  let res: Response
  try {
    res = await fetch(`${WOMPI_BASE_URL}/merchants/${encodeURIComponent(WOMPI_PUBLIC_KEY)}`, {
      method: 'GET',
    })
    if (res.status === 404 || res.status === 410) {
      res = await fetch(`${WOMPI_BASE_URL}/merchants/info`, {
        method: 'GET',
        headers: { 'x-merchant-public-key': WOMPI_PUBLIC_KEY },
      })
    }
  } catch {
    throw new Error(NO_CONNECTION)
  }
  if (!res.ok) throw new Error(failed)

  const body = await res.json().catch(() => null)
  const data = (body as { data?: Record<string, unknown> } | null)?.data
  const terms = readDocument(data?.presigned_acceptance)
  const personalData = readDocument(data?.presigned_personal_data_auth)
  if (!terms || !personalData) throw new Error(failed)
  return { terms, personalData }
}
