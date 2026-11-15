import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const startSpotlight = vi.fn()
const stopTour = vi.fn()

vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  fetchAllPages: vi.fn(),
  changePassword: vi.fn(),
}))

vi.mock('@/hooks/useTour', () => ({
  useTour: () => ({
    startTour: vi.fn(),
    resetAndStart: vi.fn(),
    startSpotlight,
    stopTour,
  }),
}))

import { fetchWithAuth } from '@/services/auth'
import { GooglePasswordBanner } from '@/components/shared/GooglePasswordBanner'
import { ProfileModal } from '@/components/shared/ProfileModal'

const json = (body: unknown) =>
  ({ ok: true, status: 200, json: async () => body, clone: () => ({}) }) as unknown as Response

beforeEach(() => {
  startSpotlight.mockReset()
  stopTour.mockReset()
  vi.mocked(fetchWithAuth).mockReset()
})

describe('GooglePasswordBanner', () => {
  it('shows for Google users without a password, opens profile tour on click, and hides after password is set', async () => {
    let hasPassword = false
    vi.mocked(fetchWithAuth).mockImplementation(async (url: string) => {
      if (String(url).endsWith('/auth/users/me/')) {
        return json({ has_usable_password: hasPassword })
      }
      return { ok: false, status: 404 } as Response
    })

    const opened: unknown[] = []
    const onOpen = (e: Event) => opened.push((e as CustomEvent).detail)
    window.addEventListener('tc:open-profile', onOpen)

    render(<GooglePasswordBanner />)
    expect(await screen.findByText(/Iniciaste sesión con Google/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Agregar contraseña/ }))
    expect(opened).toEqual([{ highlightPasswordTab: true }])

    hasPassword = true
    await act(async () => {
      window.dispatchEvent(new CustomEvent('tc:profile-updated'))
    })
    await waitFor(() =>
      expect(screen.queryByText(/Iniciaste sesión con Google/)).not.toBeInTheDocument(),
    )

    window.removeEventListener('tc:open-profile', onOpen)
  })

  it('does not render when the user already has a usable password', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(json({ has_usable_password: true }))
    render(<GooglePasswordBanner />)
    await waitFor(() => expect(fetchWithAuth).toHaveBeenCalled())
    expect(screen.queryByText(/Iniciaste sesión con Google/)).not.toBeInTheDocument()
  })
})

describe('ProfileModal password tab tour', () => {
  it('highlights the password tab via Tour when highlightPasswordTab is true', async () => {
    vi.mocked(fetchWithAuth).mockImplementation(async (url: string) => {
      if (String(url).endsWith('/auth/users/me/')) {
        return json({
          full_name: 'Ana Gómez',
          email: 'ana@gmail.com',
          role: 'operator',
          has_usable_password: false,
        })
      }
      return { ok: false, status: 404 } as Response
    })

    render(<ProfileModal onClose={() => {}} onSave={() => {}} highlightPasswordTab />)
    await screen.findByDisplayValue('ana@gmail.com')

    await waitFor(() => expect(startSpotlight).toHaveBeenCalledTimes(1))
    expect(startSpotlight).toHaveBeenCalledWith([
      expect.objectContaining({
        element: '[data-tour="profile-password-tab"]',
      }),
    ])
  })
})
