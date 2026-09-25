import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@/lib/localData', () => ({ clearLocalData: vi.fn() }))

import { clearLocalData } from '@/lib/localData'
import { logoutUser } from '@/services/auth'

describe('logoutUser', () => {
  beforeEach(() => {
    localStorage.setItem('tc_access', 'access')
    localStorage.setItem('tc_refresh', 'refresh')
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

  it('wipes the offline database along with the tokens', async () => {
    await logoutUser()

    expect(clearLocalData).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem('tc_access')).toBeNull()
    expect(localStorage.getItem('tc_refresh')).toBeNull()
  })

  it('still logs out when the wipe fails', async () => {
    vi.mocked(clearLocalData).mockRejectedValue(new Error('blocked'))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    await expect(logoutUser()).resolves.toBeUndefined()
    expect(localStorage.getItem('tc_access')).toBeNull()
  })
})
