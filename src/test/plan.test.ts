import { describe, it, expect } from 'vitest'
import { allowsCollaboratorRole, isProfessionalOrEnterprise } from '@/lib/plan'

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
  it('offers the role on a paid Profesional or Enterprise plan', () => {
    expect(allowsCollaboratorRole({ plan: 'profesional', is_trial: false })).toBe(true)
    expect(allowsCollaboratorRole({ plan: 'enterprise', is_trial: false })).toBe(true)
  })

  it('hides the role on Semilla, whatever the casing', () => {
    expect(allowsCollaboratorRole({ plan: 'semilla', is_trial: false })).toBe(false)
    expect(allowsCollaboratorRole({ plan: 'SEMILLA', is_trial: false })).toBe(false)
  })

  it('hides the role during the trial of any plan', () => {
    expect(allowsCollaboratorRole({ plan: 'profesional', is_trial: true })).toBe(false)
    expect(allowsCollaboratorRole({ plan: 'enterprise', is_trial: true })).toBe(false)
  })

  it('keeps the role while the status is still loading', () => {
    expect(allowsCollaboratorRole(null)).toBe(true)
  })
})
