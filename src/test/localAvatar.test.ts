import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  avatarToShow,
  flushLocalAvatar,
  readLocalAvatar,
  rememberServerAvatar,
  removeLocalAvatar,
  resetLocalAvatarForTests,
  saveLocalAvatar,
} from '@/lib/localAvatar'

const photo = new Blob(['png'], { type: 'image/png' })

beforeEach(() => resetLocalAvatarForTests())

describe('local profile photo', () => {
  it('keeps a photo picked offline and shows it until it syncs', async () => {
    const send = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    await saveLocalAvatar(photo, send)

    const local = await readLocalAvatar()
    expect(local?.pending).toBe('upload')
    expect(avatarToShow(local, null)).toEqual({ blob: photo })

    send.mockResolvedValue('/media/avatars/new.webp')
    await flushLocalAvatar(send)
    expect(send).toHaveBeenLastCalledWith(photo)
    const synced = await readLocalAvatar()
    expect(synced).toEqual({ blob: photo, serverUrl: '/media/avatars/new.webp', pending: null })
  })

  it('keeps a removal offline and sends it later', async () => {
    await rememberServerAvatar('/media/avatars/a.webp', async () => photo)
    const send = vi.fn().mockRejectedValue(new TypeError('offline'))
    await removeLocalAvatar(send)
    expect(avatarToShow(await readLocalAvatar(), '/media/avatars/a.webp')).toEqual({ url: null })

    send.mockResolvedValue(null)
    await flushLocalAvatar(send)
    expect(send).toHaveBeenLastCalledWith(null)
    expect((await readLocalAvatar())?.pending).toBeNull()
  })

  it('drops the pending change when the server refuses it', async () => {
    const send = vi.fn().mockRejectedValue(new Error('La foto pesa más de 2 MB.'))
    await expect(saveLocalAvatar(photo, send)).rejects.toThrow('2 MB')
    expect(await readLocalAvatar()).toEqual({ blob: null, serverUrl: null, pending: null })
  })

  it('caches the server photo so it shows offline, but never over a pending pick', async () => {
    const fetchImage = vi.fn().mockResolvedValue(photo)
    await rememberServerAvatar('/media/avatars/a.webp', fetchImage)
    expect(avatarToShow(await readLocalAvatar(), undefined)).toEqual({ blob: photo })
    await rememberServerAvatar('/media/avatars/a.webp', fetchImage)
    expect(fetchImage).toHaveBeenCalledTimes(1)

    const mine = new Blob(['mine'])
    await saveLocalAvatar(mine, vi.fn().mockRejectedValue(new TypeError('offline')))
    await rememberServerAvatar('/media/avatars/b.webp', fetchImage)
    expect((await readLocalAvatar())?.blob).toBe(mine)
  })
})
