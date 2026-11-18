import { describe, it, expect, vi, beforeEach } from 'vitest'

const status = vi.hoisted(() => ({ value: null as unknown, role: 'admin' }))
vi.mock('@/lib/statusCache', async (orig) => ({
  ...(await orig<typeof import('@/lib/statusCache')>()),
  readStatusCache: () => status.value,
}))
vi.mock('@/hooks/useRole', () => ({
  decodeToken: () => ({ role: status.role, username: null, userId: null }),
}))
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(async () => {
    throw new TypeError('Failed to fetch')
  }),
  getStoredToken: () => null,
}))

import { checkExportApproval } from '@/services/exportRequest'

describe('checkExportApproval offline', () => {
  beforeEach(() => {
    status.value = null
    status.role = 'admin'
  })

  it('approves a Profesional admin with no server row to consume', async () => {
    status.value = { plan: 'PROFESIONAL' }
    expect(await checkExportApproval('insumos')).toEqual({ approved: true, id: null })
  })

  it('approves an Enterprise admin', async () => {
    status.value = { plan: 'ENTERPRISE' }
    expect((await checkExportApproval('insumos')).approved).toBe(true)
  })

  it('keeps the approval flow for a Profesional operator', async () => {
    status.value = { plan: 'PROFESIONAL' }
    status.role = 'operator'
    expect((await checkExportApproval('insumos')).approved).toBe(false)
  })
})
