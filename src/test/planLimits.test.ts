import { describe, it, expect } from 'vitest'
import { resolvePlanLimit, planLimitReached, type PlanLimits } from '@/lib/plan'
import { ApiError } from '@/lib/apiError'
import { computeModuleAccess } from '@/hooks/useModuleAccess'
import { mayChangeActivity } from '@/lib/activity'

const LIMITS: PlanLimits = {
  users: { limit: 5, used: 3, remaining: 2, reached: false, next_plan: 'profesional' },
  facilities: { limit: 1, used: 1, remaining: 0, reached: true, next_plan: 'profesional' },
}

describe('resolvePlanLimit', () => {
  it('reads the cap the backend serves in limits', () => {
    const status = { plan: 'semilla', limits: LIMITS }
    expect(resolvePlanLimit(status, 'facilities', 0)).toEqual(LIMITS.facilities)
    expect(resolvePlanLimit(status, 'users', 99)).toEqual(LIMITS.users)
  })

  it('trusts the server over the plan table', () => {
    const limits = {
      ...LIMITS,
      facilities: { limit: 3, used: 3, remaining: 0, reached: true, next_plan: 'enterprise' },
    }
    const r = resolvePlanLimit({ plan: 'semilla', limits }, 'facilities', 0)
    expect(r?.reached).toBe(true)
    expect(r?.next_plan).toBe('enterprise')
  })

  it('has no cap on Enterprise: limit null, never reached', () => {
    const limits = {
      users: { limit: null, used: 40, remaining: null, reached: false, next_plan: null },
      facilities: { limit: null, used: 9, remaining: null, reached: false, next_plan: null },
    }
    expect(resolvePlanLimit({ plan: 'enterprise', limits }, 'users', 40)?.reached).toBe(false)
  })

  it('falls back to the plan table for a status saved before limits existed', () => {
    const r = resolvePlanLimit({ plan: 'semilla' }, 'facilities', 1)
    expect(r).toMatchObject({ limit: 1, used: 1, remaining: 0, reached: true })
    expect(r?.next_plan).toBe('profesional')
    expect(resolvePlanLimit({ plan: 'profesional' }, 'users', 4)?.reached).toBe(false)
  })

  it('is null while the status is loading', () => {
    expect(resolvePlanLimit(null, 'users', 3)).toBeNull()
  })

  describe('preferLocal: offline, or with creations that have not synced', () => {
    const status = {
      plan: 'profesional',
      limits: {
        ...LIMITS,
        facilities: { limit: 5, used: 2, remaining: 3, reached: false, next_plan: 'enterprise' },
      },
    }

    it('counts what is on the device against the last known limit', () => {
      const r = resolvePlanLimit(status, 'facilities', 5, true)
      expect(r).toMatchObject({
        limit: 5,
        used: 5,
        remaining: 0,
        reached: true,
        next_plan: 'enterprise',
      })
    })

    it('does not block while the device is under the cap, whatever the served count says', () => {
      const served = {
        ...status,
        limits: {
          ...LIMITS,
          facilities: { limit: 5, used: 5, remaining: 0, reached: true, next_plan: 'enterprise' },
        },
      }
      expect(resolvePlanLimit(served, 'facilities', 3, true)?.reached).toBe(false)
    })

    it('keeps the served answer when not asked, and when the plan has no cap', () => {
      expect(resolvePlanLimit(status, 'facilities', 5)?.reached).toBe(false)
      const unlimited = {
        plan: 'enterprise',
        limits: {
          users: LIMITS.users,
          facilities: { limit: null, used: 9, remaining: null, reached: false, next_plan: null },
        },
      }
      expect(resolvePlanLimit(unlimited, 'facilities', 99, true)?.reached).toBe(false)
    })
  })
})

describe('planLimitReached', () => {
  const body = {
    detail: 'Alcanzaste el límite de 5 usuarios en tu plan SEMILLA.',
    code: 'plan_limit_reached',
    resource: 'users',
    current_count: 5,
    limit: 5,
    plan: 'SEMILLA',
    next_plan: 'profesional',
    upgrade_url: 'https://terracoreapp.co/#precios',
  }

  it('reads the stable code, resource and next_plan of the 400', () => {
    expect(planLimitReached(new ApiError(400, body.detail, body))).toEqual({
      resource: 'users',
      nextPlan: 'profesional',
      plan: 'SEMILLA',
      upgradeUrl: 'https://terracoreapp.co/#precios',
    })
  })

  it('accepts a null next_plan (no plan above)', () => {
    const r = planLimitReached(new ApiError(400, 'x', { ...body, next_plan: null }))
    expect(r?.nextPlan).toBeNull()
  })

  it('ignores any other error', () => {
    expect(planLimitReached(new ApiError(400, 'x', { detail: 'otro' }))).toBeNull()
    expect(planLimitReached(new ApiError(403, 'x', body))).toBeNull()
    expect(planLimitReached(new Error('boom'))).toBeNull()
  })
})

describe('computeModuleAccess tools_enabled', () => {
  const base = { plan: 'semilla', operation_type: 'mixta' as const }

  it('uses tools_enabled when the backend sends it', () => {
    expect(computeModuleAccess({ ...base, tools_enabled: true }).tools).toBe(true)
    expect(computeModuleAccess({ ...base, plan: 'enterprise', tools_enabled: false }).tools).toBe(
      false,
    )
  })

  it('falls back to the plan for a status without it', () => {
    expect(computeModuleAccess(base).tools).toBe(false)
    expect(computeModuleAccess({ ...base, plan: 'profesional' }).tools).toBe(true)
  })
})

describe('mayChangeActivity', () => {
  it('is true for a write that leaves an entry', () => {
    expect(mayChangeActivity('/api/v1/facilities/', 'POST')).toBe(true)
    expect(mayChangeActivity('/api/v1/animals/import/', 'POST')).toBe(true)
    expect(mayChangeActivity('/api/v1/sync/', 'POST')).toBe(true)
    expect(mayChangeActivity('/api/v1/auth/users/', 'POST')).toBe(true)
  })

  it('is false for reads, the feed itself and the session', () => {
    expect(mayChangeActivity('/api/v1/animals/', 'GET')).toBe(false)
    expect(mayChangeActivity('/api/v1/notifications/read/', 'POST')).toBe(false)
    expect(mayChangeActivity('/api/v1/notifications/n1/', 'PATCH')).toBe(false)
    expect(mayChangeActivity('/api/v1/auth/login/', 'POST')).toBe(false)
  })
})
