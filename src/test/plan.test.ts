import { describe, it, expect } from 'vitest'
import {
  allowsCollaboratorRole,
  exportBlockedMessage,
  facilityLimitBlockedMessage,
  facilityLimitForPlan,
  isProfessionalOrEnterprise,
  userLimitForPlan,
  EXPORT_PLAN_BLOCKED_MSG,
  EXPORT_ROLE_BLOCKED_MSG,
} from '@/lib/plan'

describe('isProfessionalOrEnterprise', () => {
  it('accepts the lowercase values the API returns', () => {
    expect(isProfessionalOrEnterprise('profesional')).toBe(true)
    expect(isProfessionalOrEnterprise('enterprise')).toBe(true)
    expect(isProfessionalOrEnterprise('semilla')).toBe(false)
    expect(isProfessionalOrEnterprise('trial')).toBe(false)
  })

  it('accepts uppercase and mixed casing', () => {
    expect(isProfessionalOrEnterprise('PROFESIONAL')).toBe(true)
    expect(isProfessionalOrEnterprise('Enterprise')).toBe(true)
    expect(isProfessionalOrEnterprise('SEMILLA')).toBe(false)
  })

  it('treats a missing plan as not entitled', () => {
    expect(isProfessionalOrEnterprise(null)).toBe(false)
    expect(isProfessionalOrEnterprise(undefined)).toBe(false)
    expect(isProfessionalOrEnterprise('')).toBe(false)
  })
})

describe('allowsCollaboratorRole', () => {
  it('offers the role on Profesional or Enterprise', () => {
    expect(allowsCollaboratorRole({ plan: 'profesional' })).toBe(true)
    expect(allowsCollaboratorRole({ plan: 'enterprise' })).toBe(true)
  })

  it('hides the role on Semilla, whatever the casing', () => {
    expect(allowsCollaboratorRole({ plan: 'semilla' })).toBe(false)
    expect(allowsCollaboratorRole({ plan: 'SEMILLA' })).toBe(false)
  })

  // The backend only rejects the role on Semilla: a trial is gated by the plan
  // being tried, so the trial flag must not close it.
  it('follows the plan being tried, not the trial', () => {
    const tryingProfesional = { plan: 'profesional', is_trial: true }
    const tryingEnterprise = { plan: 'enterprise', is_trial: true }
    const tryingSemilla = { plan: 'semilla', is_trial: true }
    expect(allowsCollaboratorRole(tryingProfesional)).toBe(true)
    expect(allowsCollaboratorRole(tryingEnterprise)).toBe(true)
    expect(allowsCollaboratorRole(tryingSemilla)).toBe(false)
  })

  it('keeps the role while the status is still loading', () => {
    expect(allowsCollaboratorRole(null)).toBe(true)
  })
})

describe('userLimitForPlan', () => {
  it('caps each plan at what it sells', () => {
    expect(userLimitForPlan({ plan: 'semilla' })).toBe(5)
    expect(userLimitForPlan({ plan: 'profesional' })).toBe(10)
    expect(userLimitForPlan({ plan: 'enterprise' })).toBeNull()
  })

  it('accepts the casing the API may return', () => {
    expect(userLimitForPlan({ plan: 'PROFESIONAL' })).toBe(10)
    expect(userLimitForPlan({ plan: 'Semilla' })).toBe(5)
  })

  it('does not cap while the status is loading or the plan is unknown', () => {
    expect(userLimitForPlan(null)).toBeNull()
    expect(userLimitForPlan({ plan: 'whatever' })).toBeNull()
  })
})

describe('facilityLimitForPlan', () => {
  it('caps each plan at what it sells, same numbers as FACILITY_LIMITS on the backend', () => {
    expect(facilityLimitForPlan({ plan: 'semilla' })).toBe(1)
    expect(facilityLimitForPlan({ plan: 'profesional' })).toBe(5)
    expect(facilityLimitForPlan({ plan: 'enterprise' })).toBeNull()
  })

  it('accepts the casing the API may return', () => {
    expect(facilityLimitForPlan({ plan: 'SEMILLA' })).toBe(1)
    expect(facilityLimitForPlan({ plan: 'Profesional' })).toBe(5)
  })

  it('does not cap while the status is loading or the plan is unknown', () => {
    expect(facilityLimitForPlan(null)).toBeNull()
    expect(facilityLimitForPlan({ plan: 'whatever' })).toBeNull()
  })
})

describe('facilityLimitBlockedMessage', () => {
  it('points Semilla at Profesional, naming its 5-facility cap', () => {
    expect(facilityLimitBlockedMessage('semilla')).toBe('Mejora a Profesional para hasta 5 sedes.')
  })

  it('points Profesional at Enterprise, which sells no cap', () => {
    expect(facilityLimitBlockedMessage('profesional')).toBe(
      'Mejora a Enterprise para sedes ilimitadas.',
    )
  })
})

describe('exportBlockedMessage', () => {
  it('offers the upgrade when the plan is what blocks', () => {
    expect(exportBlockedMessage('plan')).toBe(EXPORT_PLAN_BLOCKED_MSG)
    expect(exportBlockedMessage('plan')).toMatch(/mejora a profesional/i)
  })

  it('points at the administrator when the role is what blocks', () => {
    expect(exportBlockedMessage('role')).toBe(EXPORT_ROLE_BLOCKED_MSG)
  })
})
