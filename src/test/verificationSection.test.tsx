import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  fetchAllPages: vi.fn(),
}))

import { fetchWithAuth } from '@/services/auth'
import { VerificationSection } from '@/components/shared/VerificationSection'

const json = (body: unknown, status = 200) =>
  ({ ok: status < 400, status, json: async () => body, clone: () => ({}) }) as unknown as Response

const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])
const PDF = new TextEncoder().encode('%PDF-1.4 x')
const NONE = {
  status: 'none',
  submitted_at: null,
  reviewed_at: null,
  rejection_reason: '',
  identity_verified: false,
  company_verified: false,
}
let posted: FormData | null

beforeEach(() => {
  posted = null
  vi.mocked(fetchWithAuth).mockReset()
  vi.mocked(fetchWithAuth).mockImplementation(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      posted = init.body as FormData
      return json({ ...NONE, status: 'pending' }, 201)
    }
    return json(NONE)
  })
})

const file = (bytes: Uint8Array, name: string, type: string) =>
  new File([bytes as BlobPart], name, { type })

describe('VerificationSection', () => {
  it('sends both sides and the RUT only with consent, then shows it under review', async () => {
    render(<VerificationSection hasNit />)
    expect(await screen.findByText('Sin verificar')).toBeInTheDocument()
    const send = screen.getByRole('button', { name: /Enviar para verificar/ })

    await userEvent.upload(
      screen.getByLabelText('Documento, frente'),
      file(JPG, 'f.jpg', 'image/jpeg'),
    )
    await userEvent.upload(
      screen.getByLabelText('Documento, reverso'),
      file(JPG, 'b.jpg', 'image/jpeg'),
    )
    await userEvent.upload(
      screen.getByLabelText('RUT de la empresa'),
      file(PDF, 'rut.pdf', 'application/pdf'),
    )
    expect(send).toBeDisabled()

    await userEvent.click(screen.getByLabelText(/Autorizo a TerraCore/))
    await waitFor(() => expect(send).toBeEnabled())
    await userEvent.click(send)

    expect(await screen.findByText('En revisión')).toBeInTheDocument()
    expect(posted?.get('consent')).toBe('true')
    expect((posted?.get('rut') as File).name).toBe('rut.pdf')
  })

  it('refuses a document that is not an image before sending', async () => {
    render(<VerificationSection hasNit />)
    await screen.findByText('Sin verificar')
    await userEvent.upload(
      screen.getByLabelText('Documento, frente'),
      file(PDF, 'f.jpg', 'image/jpeg'),
      { applyAccept: false },
    )
    expect(
      await screen.findByText('No se permite ese tipo de archivo, solo JPG, PNG o WEBP.'),
    ).toBeInTheDocument()
  })

  it('shows the reason of a refusal and lets the admin send again', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      json({ ...NONE, status: 'rejected', rejection_reason: 'La foto está borrosa.' }),
    )
    render(<VerificationSection hasNit={false} />)
    expect(await screen.findByText(/La foto está borrosa/)).toBeInTheDocument()
    expect(screen.getByText('Guarda primero el NIT')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Enviar para verificar/ })).toBeInTheDocument()
  })
})
