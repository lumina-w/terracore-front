import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('@/components/layout/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
const fetchWithAuth = vi.hoisted(() => vi.fn())
vi.mock('@/services/auth', () => ({ fetchWithAuth }))

import { NotificationPreferencesPage } from '@/features/notifications/NotificationPreferencesPage'

const prefs = (over = {}) => ({
  whatsapp_available: true,
  whatsapp_enabled: false,
  whatsapp_categories: ['stock', 'vaccines'],
  whatsapp_consent_at: null,
  whatsapp_active: false,
  phone_masked: '+57 ******4567',
  phone_valid: true,
  categories: [
    { key: 'stock', label: 'Stock bajo o crítico de insumos' },
    { key: 'vaccines', label: 'Vacunas de mañana o vencidas' },
  ],
  ...over,
})

const ok = (body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers })

describe('NotificationPreferencesPage', () => {
  beforeEach(() => fetchWithAuth.mockReset())

  it('shows the masked phone and opts in with a PATCH', async () => {
    fetchWithAuth
      .mockResolvedValueOnce(ok(prefs()))
      .mockResolvedValueOnce(ok(prefs({ whatsapp_enabled: true, whatsapp_active: true })))
    render(<NotificationPreferencesPage />)
    expect(await screen.findByText(/\+57 \*{6}4567/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('switch'))

    await waitFor(() => expect(fetchWithAuth).toHaveBeenCalledTimes(2))
    const [url, init] = fetchWithAuth.mock.calls[1]
    expect(url).toBe('/api/v1/notifications/preferences/')
    expect(init.method).toBe('PATCH')
    expect(JSON.parse(init.body)).toEqual({ whatsapp_enabled: true })
    expect(await screen.findByText('Stock bajo o crítico de insumos')).toBeInTheDocument()
  })

  it('warns and blocks the switch when there is no valid phone', async () => {
    fetchWithAuth.mockResolvedValueOnce(ok(prefs({ phone_valid: false, phone_masked: '' })))
    render(<NotificationPreferencesPage />)
    expect(await screen.findByText(/Agrega en tu perfil un teléfono/)).toBeInTheDocument()
    expect(screen.getByRole('switch')).toBeDisabled()
  })

  it('shows the backend refusal in Spanish', async () => {
    fetchWithAuth.mockResolvedValueOnce(ok(prefs())).mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: 'Tu rol no recibe notificaciones.' }), {
        status: 400,
      }),
    )
    render(<NotificationPreferencesPage />)
    await userEvent.click(await screen.findByRole('switch'))
    expect(await screen.findByText('Tu rol no recibe notificaciones.')).toBeInTheDocument()
  })

  it('says when a change is waiting for the connection', async () => {
    fetchWithAuth
      .mockResolvedValueOnce(ok(prefs()))
      .mockResolvedValueOnce(ok(prefs({ whatsapp_enabled: true }), { 'X-TC-Queued': '1' }))
    render(<NotificationPreferencesPage />)
    await userEvent.click(await screen.findByRole('switch'))
    expect(await screen.findByText(/cuando vuelva la conexión/)).toBeInTheDocument()
  })
})
