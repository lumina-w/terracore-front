import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  fetchAllPages: vi.fn(),
  changePassword: vi.fn(),
}))

import { fetchWithAuth } from '@/services/auth'
import { ProfileModal } from '@/components/shared/ProfileModal'
import { resetLocalAvatarForTests } from '@/lib/localAvatar'

const json = (body: unknown) =>
  ({ ok: true, status: 200, json: async () => body, clone: () => ({}) }) as unknown as Response

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
let uploads = 0

beforeEach(() => {
  uploads = 0
  resetLocalAvatarForTests()
  URL.createObjectURL = vi.fn(() => `blob:${window.location.origin}/photo`)
  URL.revokeObjectURL = vi.fn()
  localStorage.clear()
  vi.mocked(fetchWithAuth).mockReset()
  vi.mocked(fetchWithAuth).mockImplementation(async (url: string, init?: RequestInit) => {
    if (String(url).endsWith('/auth/users/me/avatar/') && init?.method === 'POST') {
      uploads += 1
      return json({ avatar: '/media/avatars/abc.webp' })
    }
    if (String(url).endsWith('/auth/users/me/')) {
      return json({
        full_name: 'Ana Gómez',
        email: 'ana@gmail.com',
        role: 'operator',
        avatar: null,
      })
    }
    return { ok: false, status: 404 } as Response
  })
})

describe('ProfileModal photo', () => {
  it('uploads a photo and stays open, telling the layout through onNotify', async () => {
    const onSave = vi.fn()
    const onNotify = vi.fn()
    const onClose = vi.fn()
    const { container } = render(
      <ProfileModal onClose={onClose} onSave={onSave} onNotify={onNotify} />,
    )
    await screen.findByDisplayValue('ana@gmail.com')
    const input = container.querySelector('input[type="file"]') as HTMLInputElement
    await userEvent.upload(input, new File([PNG], 'foto.png', { type: 'image/png' }))

    await waitFor(() => expect(onNotify).toHaveBeenCalledWith('Foto actualizada'))
    expect(uploads).toBe(1)
    expect(onSave).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    // The photo kept on the device is drawn, so it still shows offline.
    expect(await screen.findByAltText('Foto de Ana Gómez')).toHaveAttribute(
      'src',
      `blob:${window.location.origin}/photo`,
    )
  })

  it('refuses a file that is not an image before sending it', async () => {
    const { container } = render(<ProfileModal onClose={() => {}} onSave={() => {}} />)
    await screen.findByDisplayValue('ana@gmail.com')
    const input = container.querySelector('input[type="file"]') as HTMLInputElement
    await userEvent.upload(
      input,
      new File(['<script>x</script>'], 'foto.png', { type: 'image/png' }),
      { applyAccept: false },
    )
    expect(await screen.findByRole('alert')).toHaveTextContent('JPG, PNG o WEBP')
    expect(uploads).toBe(0)
  })
  it('saves a photo picked offline and sends it when the connection returns', async () => {
    let online = false
    vi.mocked(fetchWithAuth).mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).endsWith('/auth/users/me/avatar/') && init?.method === 'POST') {
        if (!online) throw new TypeError('Failed to fetch')
        uploads += 1
        return json({ avatar: '/media/avatars/abc.webp' })
      }
      if (String(url).endsWith('/auth/users/me/')) {
        return json({
          full_name: 'Ana Gómez',
          email: 'ana@gmail.com',
          role: 'operator',
          avatar: null,
        })
      }
      return { ok: false, status: 404 } as Response
    })
    const onNotify = vi.fn()
    const { container } = render(
      <ProfileModal onClose={() => {}} onSave={() => {}} onNotify={onNotify} />,
    )
    await screen.findByDisplayValue('ana@gmail.com')
    const input = container.querySelector('input[type="file"]') as HTMLInputElement
    await userEvent.upload(input, new File([PNG], 'foto.png', { type: 'image/png' }))

    await waitFor(() => expect(onNotify).toHaveBeenCalledWith('Foto actualizada'))
    expect(await screen.findByAltText('Foto de Ana Gómez')).toHaveAttribute(
      'src',
      `blob:${window.location.origin}/photo`,
    )
    expect(uploads).toBe(0)

    online = true
    window.dispatchEvent(new Event('online'))
    await waitFor(() => expect(uploads).toBe(1))
  })
})
