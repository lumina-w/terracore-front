import { describe, it, expect } from 'vitest'
import { isProfessionalOrEnterprise } from '@/lib/plan'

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
