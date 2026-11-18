import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * `lib/wompi.ts` against the shapes of the Wompi documentation (docs.wompi.co,
 * Colombia, read on 2026-11-12). No request leaves the test: `fetch` is a mock,
 * so this checks what we send and how we read the answer, not that Wompi takes it.
 */

const PUBLIC_KEY = 'pub_test_FakeKeyForTests'
const BASE_URL = 'https://sandbox.wompi.co/v1'

// The example answer of `GET /merchants/{public_key}` (and `/merchants/info`), trimmed to what the page shows.
const MERCHANT_INFO = {
  data: {
    presigned_acceptance: {
      acceptance_token: 'eyJhbGciOiJIUzI1NiJ9.terms.signature',
      permalink:
        'https://wompi.co/wp-content/uploads/2019/09/TERMINOS-Y-CONDICIONES-DE-USO-USUARIOS-WOMPI.pdf',
      type: 'END_USER_POLICY',
    },
    presigned_personal_data_auth: {
      acceptance_token: 'eyJhbGciOiJIUzI1NiJ9.personal-data.signature',
      permalink:
        'https://wompi.com/assets/downloadble/autorizacion-administracion-datos-personales.pdf',
      type: 'PERSONAL_DATA_AUTH',
    },
  },
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

const fetchMock = vi.fn()

async function loadLib() {
  // The module reads the env once, when it loads.
  vi.resetModules()
  return import('@/lib/wompi')
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('VITE_WOMPI_PUBLIC_KEY', PUBLIC_KEY)
  vi.stubEnv('VITE_WOMPI_BASE_URL', BASE_URL)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('fetchAcceptanceTokens', () => {
  it('asks GET /merchants/{public_key} with no custom header, so no CORS preflight', async () => {
    fetchMock.mockResolvedValue(json(MERCHANT_INFO))
    const { fetchAcceptanceTokens } = await loadLib()

    await fetchAcceptanceTokens()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(`${BASE_URL}/merchants/${PUBLIC_KEY}`)
    expect(init.method).toBe('GET')
    // Wompi's preflight does not allow x-merchant-public-key: a custom header
    // here would make the browser block the request.
    expect(init.headers).toBeUndefined()
  })

  it('falls back to GET /merchants/info with the header when the path endpoint is retired', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ error: { type: 'NOT_FOUND_ERROR' } }, 404))
      .mockResolvedValueOnce(json(MERCHANT_INFO))
    const { fetchAcceptanceTokens } = await loadLib()

    const tokens = await fetchAcceptanceTokens()

    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit]
    expect(url).toBe(`${BASE_URL}/merchants/info`)
    expect(init.headers).toEqual({ 'x-merchant-public-key': PUBLIC_KEY })
    expect(tokens.terms.token).toBe(MERCHANT_INFO.data.presigned_acceptance.acceptance_token)
  })

  it('returns both tokens and the link of each document', async () => {
    fetchMock.mockResolvedValue(json(MERCHANT_INFO))
    const { fetchAcceptanceTokens } = await loadLib()

    const tokens = await fetchAcceptanceTokens()

    expect(tokens).toEqual({
      terms: {
        token: MERCHANT_INFO.data.presigned_acceptance.acceptance_token,
        permalink: MERCHANT_INFO.data.presigned_acceptance.permalink,
      },
      personalData: {
        token: MERCHANT_INFO.data.presigned_personal_data_auth.acceptance_token,
        permalink: MERCHANT_INFO.data.presigned_personal_data_auth.permalink,
      },
    })
  })

  it('fails with a message the user can act on when the network is down', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const { fetchAcceptanceTokens } = await loadLib()

    await expect(fetchAcceptanceTokens()).rejects.toThrow('Sin conexión. Verifica tu red.')
  })

  it('fails when Wompi answers with an error', async () => {
    fetchMock.mockResolvedValue(json({ error: { type: 'INVALID_ACCESS_TOKEN' } }, 401))
    const { fetchAcceptanceTokens } = await loadLib()

    await expect(fetchAcceptanceTokens()).rejects.toThrow(/documentos de Wompi/)
  })

  it.each([
    ['the personal data authorization is missing', { presigned_personal_data_auth: undefined }],
    ['the terms are missing', { presigned_acceptance: undefined }],
    [
      'a token is empty',
      { presigned_acceptance: { acceptance_token: '', permalink: 'https://wompi.co/a.pdf' } },
    ],
  ])('fails when %s: one document alone is not enough', async (_name, override) => {
    fetchMock.mockResolvedValue(json({ data: { ...MERCHANT_INFO.data, ...override } }))
    const { fetchAcceptanceTokens } = await loadLib()

    await expect(fetchAcceptanceTokens()).rejects.toThrow(/documentos de Wompi/)
  })

  it.each(['javascript:alert(1)', 'http://wompi.co/terminos.pdf', 'not a url', ''])(
    'refuses a permalink that is not an https url (%s): it ends up in an href',
    async (permalink) => {
      fetchMock.mockResolvedValue(
        json({
          data: {
            ...MERCHANT_INFO.data,
            presigned_acceptance: { acceptance_token: 'token', permalink },
          },
        }),
      )
      const { fetchAcceptanceTokens } = await loadLib()

      await expect(fetchAcceptanceTokens()).rejects.toThrow(/documentos de Wompi/)
    },
  )
})

describe('tokenizeCard', () => {
  const CARD = {
    number: '4242 4242 4242 4242',
    exp_month: '08',
    exp_year: '28',
    cvc: '123',
    card_holder: 'José Pérez',
  }

  it('posts the card to /tokens/cards with the public key and returns the token', async () => {
    fetchMock.mockResolvedValue(
      json(
        {
          status: 'CREATED',
          data: { id: 'tok_test_1_Fake', brand: 'VISA', last_four: '4242' },
        },
        201,
      ),
    )
    const { tokenizeCard } = await loadLib()

    const result = await tokenizeCard(CARD)

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(`${BASE_URL}/tokens/cards`)
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${PUBLIC_KEY}`)
    expect(JSON.parse(init.body as string).number).toBe('4242424242424242')
    expect(result).toEqual({ token: 'tok_test_1_Fake', last_four: '4242', brand: 'VISA' })
  })

  it('shows the message of a 422, whose messages come keyed by field', async () => {
    fetchMock.mockResolvedValue(
      json(
        {
          error: {
            type: 'INPUT_VALIDATION_ERROR',
            messages: { number: ['El número de tarjeta no es válido'] },
          },
        },
        422,
      ),
    )
    const { tokenizeCard } = await loadLib()

    await expect(tokenizeCard(CARD)).rejects.toThrow('El número de tarjeta no es válido')
  })

  it('shows the reason of the other error types', async () => {
    fetchMock.mockResolvedValue(
      json({ error: { type: 'INVALID_ACCESS_TOKEN', reason: 'La llave no corresponde.' } }, 401),
    )
    const { tokenizeCard } = await loadLib()

    await expect(tokenizeCard(CARD)).rejects.toThrow('La llave no corresponde.')
  })

  it('falls back to a generic message when the body says nothing', async () => {
    fetchMock.mockResolvedValue(new Response('bad gateway', { status: 502 }))
    const { tokenizeCard } = await loadLib()

    await expect(tokenizeCard(CARD)).rejects.toThrow(/Error al procesar la tarjeta/)
  })
})
