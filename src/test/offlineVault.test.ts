import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@/lib/localData', () => ({ clearLocalData: vi.fn() }))

import { clearLocalData } from '@/lib/localData'
import { changePassword, logoutUser } from '@/services/auth'
import {
  canSealSession,
  createVault,
  dropVault,
  sealSession,
  unlockSession,
} from '@/lib/offlineVault'

const SESSION = { access: 'access-1', refresh: 'refresh-1' }

describe('signing back in without a connection', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) })),
    )
    vi.mocked(clearLocalData).mockReset().mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('opens the sealed session with the same email and password', async () => {
    await createVault('Ana@Finca.co ', 'secreto-123')
    expect(await sealSession(SESSION)).toBe(true)
    expect(canSealSession()).toBe(false)

    const result = await unlockSession('ana@finca.co', 'secreto-123')
    expect(result).toEqual({ ok: true, session: SESSION })
    // Open again: the next logout can seal it without the password.
    expect(canSealSession()).toBe(true)
  })

  it('refuses a wrong password and an account it never held', async () => {
    await createVault('ana@finca.co', 'secreto-123')
    await sealSession(SESSION)

    expect(await unlockSession('ana@finca.co', 'otra')).toEqual({ ok: false, reason: 'wrong' })
    expect(await unlockSession('luis@finca.co', 'secreto-123')).toEqual({
      ok: false,
      reason: 'none',
    })
  })

  it('keeps nothing in clear after the logout', async () => {
    await createVault('ana@finca.co', 'secreto-123')
    await sealSession(SESSION)
    const stored = Object.values({ ...localStorage }).join(' ')
    expect(stored).not.toContain('refresh-1')
    expect(stored).not.toContain('secreto-123')
  })

  it('seals a password session on logout: no revoke, no wipe', async () => {
    localStorage.setItem('tc_access', 'access-1')
    localStorage.setItem('tc_refresh', 'refresh-1')
    await createVault('ana@finca.co', 'secreto-123')

    await logoutUser()

    expect(fetch).not.toHaveBeenCalled()
    expect(clearLocalData).not.toHaveBeenCalled()
    expect(localStorage.getItem('tc_refresh')).toBeNull()
    expect(await unlockSession('ana@finca.co', 'secreto-123')).toEqual({
      ok: true,
      session: SESSION,
    })
  })

  it('still revokes and wipes a session without a vault (Google)', async () => {
    localStorage.setItem('tc_access', 'access-1')
    localStorage.setItem('tc_refresh', 'refresh-1')
    dropVault()

    await logoutUser()

    expect(fetch).toHaveBeenCalledTimes(1)
    expect(clearLocalData).toHaveBeenCalledTimes(1)
  })

  it('opens with the new password after a password change', async () => {
    localStorage.setItem('tc_access', 'access-1')
    localStorage.setItem('tc_refresh', 'refresh-1')
    await createVault('ana@finca.co', 'secreto-123')

    await changePassword('secreto-123', 'nueva-456')
    await logoutUser()

    expect((await unlockSession('ana@finca.co', 'secreto-123')).ok).toBe(false)
    expect((await unlockSession('ana@finca.co', 'nueva-456')).ok).toBe(true)
  })
})
