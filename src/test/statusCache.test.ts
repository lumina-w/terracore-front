import { afterEach, describe, expect, it } from 'vitest'
import { clearStatusCache, readStatusCache, writeStatusCache } from '@/lib/statusCache'
import { computeModuleAccess } from '@/hooks/useModuleAccess'

function signIn(userId: string) {
  const payload = btoa(JSON.stringify({ user_id: userId, tenant_id: 't1' }))
  localStorage.setItem('tc_access', `header.${payload}.signature`)
}

afterEach(() => localStorage.clear())

describe('status cache', () => {
  it('gives the last known plan back to the same user', () => {
    signIn('u1')
    writeStatusCache({ plan: 'semilla', operation_type: 'mixta' })
    expect(readStatusCache<{ plan: string }>()?.plan).toBe('semilla')
  })

  it('never hands one user the status of another', () => {
    signIn('u1')
    writeStatusCache({ plan: 'profesional', operation_type: 'mixta' })
    signIn('u2')
    expect(readStatusCache()).toBeNull()
  })

  it('is gone after clearing it', () => {
    signIn('u1')
    writeStatusCache({ plan: 'semilla' })
    clearStatusCache()
    expect(readStatusCache()).toBeNull()
  })

  it('an offline cold start on semilla keeps Herramientas hidden', () => {
    signIn('u1')
    writeStatusCache({ plan: 'semilla', operation_type: 'mixta' })
    const cached = readStatusCache<{ plan: string; operation_type: 'mixta' }>()
    expect(computeModuleAccess(cached).tools).toBe(false)
  })

  it('an offline cold start on profesional shows Herramientas', () => {
    signIn('u1')
    writeStatusCache({ plan: 'profesional', operation_type: 'mixta' })
    const cached = readStatusCache<{ plan: string; operation_type: 'mixta' }>()
    expect(computeModuleAccess(cached).tools).toBe(true)
  })
})
