import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const fetchWithAuth = vi.hoisted(() => vi.fn())
vi.mock('@/services/auth', () => ({ fetchWithAuth }))

import { NotificationPreferencesModal } from '@/features/notifications/NotificationPreferencesModal'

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

describe('NotificationPreferencesModal', () => {
  beforeEach(() => fetchWithAuth.mockReset())

  it('shows WhatsApp as disabled with a coming-soon tooltip', async () => {
    fetchWithAuth.mockResolvedValueOnce(ok(prefs()))
    render(<NotificationPreferencesModal onClose={() => {}} />)

    const whatsappSwitch = await screen.findByRole('switch', {
      name: 'Recibir avisos por WhatsApp',
    })
    expect(whatsappSwitch).toBeDisabled()
    expect(whatsappSwitch).not.toBeChecked()

    await userEvent.hover(whatsappSwitch)
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Pronto estará disponible')
  })

  it('shows the backend refusal in Spanish', async () => {
    Object.defineProperty(window, 'PushManager', { value: class {}, configurable: true })
    Object.defineProperty(window, 'Notification', { value: {}, configurable: true })
    Object.defineProperty(navigator, 'serviceWorker', { value: {}, configurable: true })
    try {
      fetchWithAuth
        .mockResolvedValueOnce(ok(prefs({ webpush_available: true, webpush_enabled: false })))
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ detail: 'Tu rol no recibe notificaciones.' }), {
            status: 400,
          }),
        )
      render(<NotificationPreferencesModal onClose={() => {}} />)
      await userEvent.click(
        await screen.findByRole('switch', { name: 'Recibir avisos en este dispositivo' }),
      )
      expect(await screen.findByText('Tu rol no recibe notificaciones.')).toBeInTheDocument()
    } finally {
      Reflect.deleteProperty(window, 'PushManager')
      Reflect.deleteProperty(window, 'Notification')
      Reflect.deleteProperty(navigator, 'serviceWorker')
    }
  })

  it('says when a change is waiting for the connection', async () => {
    Object.defineProperty(window, 'PushManager', { value: class {}, configurable: true })
    Object.defineProperty(window, 'Notification', { value: {}, configurable: true })
    Object.defineProperty(navigator, 'serviceWorker', { value: {}, configurable: true })
    try {
      fetchWithAuth
        .mockResolvedValueOnce(ok(prefs({ webpush_available: true, webpush_enabled: false })))
        .mockResolvedValueOnce(
          ok(prefs({ webpush_available: true, webpush_enabled: true }), { 'X-TC-Queued': '1' }),
        )
      render(<NotificationPreferencesModal onClose={() => {}} />)
      await userEvent.click(
        await screen.findByRole('switch', { name: 'Recibir avisos en este dispositivo' }),
      )
      expect(await screen.findByText(/cuando vuelva la conexión/)).toBeInTheDocument()
    } finally {
      Reflect.deleteProperty(window, 'PushManager')
      Reflect.deleteProperty(window, 'Notification')
      Reflect.deleteProperty(navigator, 'serviceWorker')
    }
  })

  it('subscribes and unsubscribes Web Push when the browser supports PushManager', async () => {
    const fakeSub = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/dev-1',
      toJSON: () => ({
        endpoint: 'https://fcm.googleapis.com/fcm/send/dev-1',
        keys: { p256dh: 'cDI1NmRoLWtleQ', auth: 'YXV0aC1zZWNyZXQtMTY' },
      }),
      unsubscribe: vi.fn().mockResolvedValue(true),
    }
    const subscribeMock = vi.fn().mockResolvedValue(fakeSub)
    const getSubscriptionMock = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(fakeSub)

    Object.defineProperty(window, 'PushManager', {
      value: class {},
      configurable: true,
    })
    Object.defineProperty(window, 'Notification', {
      value: { requestPermission: vi.fn().mockResolvedValue('granted') },
      configurable: true,
    })
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        ready: Promise.resolve({
          pushManager: {
            getSubscription: getSubscriptionMock,
            subscribe: subscribeMock,
          },
        }),
      },
      configurable: true,
    })

    try {
      fetchWithAuth
        .mockResolvedValueOnce(
          ok(
            prefs({
              webpush_available: true,
              webpush_vapid_public_key:
                'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
              webpush_enabled: false,
              webpush_categories: ['stock', 'vaccines'],
            }),
          ),
        )
        .mockResolvedValueOnce(
          ok(
            prefs({
              webpush_available: true,
              webpush_vapid_public_key:
                'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
              webpush_enabled: true,
              webpush_active: true,
              webpush_subscriptions_count: 1,
              webpush_categories: ['stock', 'vaccines'],
            }),
          ),
        )
        .mockResolvedValueOnce(
          ok(
            prefs({
              webpush_available: true,
              webpush_enabled: false,
              webpush_active: false,
              webpush_subscriptions_count: 0,
            }),
          ),
        )

      render(<NotificationPreferencesModal onClose={() => {}} />)
      const pushSwitch = await screen.findByRole('switch', {
        name: 'Recibir avisos en este dispositivo',
      })
      await userEvent.click(pushSwitch)

      await waitFor(() => expect(fetchWithAuth).toHaveBeenCalledTimes(2))
      expect(fetchWithAuth.mock.calls[1][0]).toBe('/api/v1/notifications/webpush/subscribe/')
      expect(JSON.parse(fetchWithAuth.mock.calls[1][1].body)).toEqual({
        endpoint: 'https://fcm.googleapis.com/fcm/send/dev-1',
        keys: { p256dh: 'cDI1NmRoLWtleQ', auth: 'YXV0aC1zZWNyZXQtMTY' },
      })
      expect(await screen.findByText(/Activo en 1 dispositivo/)).toBeInTheDocument()

      await userEvent.click(
        screen.getByRole('switch', { name: 'Recibir avisos en este dispositivo' }),
      )
      await waitFor(() => expect(fetchWithAuth).toHaveBeenCalledTimes(3))
      expect(fetchWithAuth.mock.calls[2][0]).toBe('/api/v1/notifications/webpush/unsubscribe/')
      expect(fakeSub.unsubscribe).toHaveBeenCalled()
    } finally {
      Reflect.deleteProperty(window, 'PushManager')
    }
  })
})
