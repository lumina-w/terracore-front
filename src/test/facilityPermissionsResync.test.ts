import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

// Changing the facilities the user of this device may see asks the next sync
// for a full pull: the incremental one neither brings the rows of a facility
// gained nor drops the ones of a facility lost.
vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
vi.mock('@/lib/sync', () => ({ requestFullPull: vi.fn() }))
vi.mock('@/features/facilities/facilitiesService', () => ({
  getFacilityPermissions: vi.fn(),
  grantFacilityAccess: vi.fn(),
  revokeFacilityAccess: vi.fn(),
}))
const token = vi.hoisted(() => ({ value: null as string | null }))
vi.mock('@/services/auth', () => ({ getStoredToken: () => token.value }))

import { requestFullPull } from '@/lib/sync'
import {
  getFacilityPermissions,
  grantFacilityAccess,
  revokeFacilityAccess,
} from '@/features/facilities/facilitiesService'
import { useFacilityPermissions } from '@/hooks/useFacilityPermissions'

function accessToken(claims: Record<string, unknown>): string {
  const segment = btoa(JSON.stringify(claims))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
  return `header.${segment}.signature`
}

const PERMISSIONS = [
  { id: 'p-me', user: 'u-me', facility: 'f-1', created_at: '2026-09-29T10:00:00Z' },
  { id: 'p-other', user: 'u-other', facility: 'f-1', created_at: '2026-09-29T10:00:00Z' },
]

beforeEach(() => {
  vi.mocked(requestFullPull).mockReset()
  vi.mocked(getFacilityPermissions).mockResolvedValue(PERMISSIONS)
  vi.mocked(revokeFacilityAccess).mockResolvedValue(undefined)
  vi.mocked(grantFacilityAccess).mockImplementation(async (user, facility) => ({
    id: `p-${user}-${facility}`,
    user,
    facility,
    created_at: '2026-09-29T11:00:00Z',
  }))
  token.value = accessToken({ tenant_id: 't-1', user_id: 'u-me' })
})

async function loaded() {
  const hook = renderHook(() => useFacilityPermissions())
  await waitFor(() => expect(hook.result.current.loading).toBe(false))
  return hook
}

describe('useFacilityPermissions and the offline data', () => {
  it('asks for a full pull when the access of this user is revoked', async () => {
    const { result } = await loaded()

    await result.current.revoke('p-me')

    expect(requestFullPull).toHaveBeenCalledTimes(1)
  })

  it('asks for one when this user is granted a facility', async () => {
    const { result } = await loaded()

    await result.current.grant('u-me', 'f-2')

    expect(requestFullPull).toHaveBeenCalledTimes(1)
  })

  it('leaves the offline data alone when the access changed is someone else', async () => {
    const { result } = await loaded()

    await result.current.revoke('p-other')
    await result.current.grant('u-other', 'f-2')

    expect(requestFullPull).not.toHaveBeenCalled()
  })

  it('asks for nothing when the change failed', async () => {
    vi.mocked(revokeFacilityAccess).mockRejectedValue(new Error('No tienes permiso.'))
    const { result } = await loaded()

    await expect(result.current.revoke('p-me')).rejects.toThrow('No tienes permiso.')

    expect(requestFullPull).not.toHaveBeenCalled()
  })

  it('synchronizes granted and revoked permissions immediately across mounted hooks without page reload', async () => {
    const first = await loaded()
    const second = await loaded()

    await second.result.current.grant('u-other', 'f-2')
    await waitFor(() =>
      expect(first.result.current.permissions.some((p) => p.id === 'p-u-other-f-2')).toBe(true),
    )

    await second.result.current.revoke('p-other')
    await waitFor(() =>
      expect(first.result.current.permissions.some((p) => p.id === 'p-other')).toBe(false),
    )
  })
})
