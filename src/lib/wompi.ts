const WOMPI_PUBLIC_KEY = import.meta.env.VITE_WOMPI_PUBLIC_KEY as string
const WOMPI_BASE_URL: string =
  (import.meta.env.VITE_WOMPI_BASE_URL as string) ?? 'https://sandbox.wompi.co/v1'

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
    throw new Error('Sin conexión. Verifica tu red.')
  }

  const body = await res.json().catch(() => ({}))
  if (res.status !== 201) {
    const messages: string[] | undefined = body?.error?.messages
    const msg =
      messages?.[0] ??
      (body?.error?.message as string | undefined) ??
      'Error al procesar la tarjeta. Verifica los datos.'
    throw new Error(msg)
  }

  const data = body.data ?? body
  return {
    token: data.id as string,
    last_four: (data.last_four as string | undefined) ?? cleanNumber.slice(-4),
    brand: (data.brand as string | undefined) ?? 'UNKNOWN',
  }
}
