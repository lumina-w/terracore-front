import { describe, it, expect } from 'vitest'
import { recommendPlanByUsage, getPlanDetails } from '@/lib/planRecommendation'

describe('recommendPlanByUsage', () => {
  it('returns SEMILLA for 1 site, 5 or fewer users', () => {
    expect(recommendPlanByUsage(1, 1)).toBe('SEMILLA')
    expect(recommendPlanByUsage(5, 1)).toBe('SEMILLA')
  })

  it('returns PROFESIONAL for 6-15 users', () => {
    expect(recommendPlanByUsage(6, 1)).toBe('PROFESIONAL')
    expect(recommendPlanByUsage(15, 2)).toBe('PROFESIONAL')
  })

  it('returns ENTERPRISE for 16+ users', () => {
    expect(recommendPlanByUsage(16, 1)).toBe('ENTERPRISE')
    expect(recommendPlanByUsage(50, 5)).toBe('ENTERPRISE')
  })

  it('returns ENTERPRISE for more than 3 sites', () => {
    expect(recommendPlanByUsage(3, 4)).toBe('ENTERPRISE')
  })
})

describe('getPlanDetails', () => {
  it('returns details for known plans', () => {
    expect(getPlanDetails('SEMILLA').sedes).toBe('1 sede')
    expect(getPlanDetails('PROFESIONAL').sedes).toBe('3 sedes')
    expect(getPlanDetails('ENTERPRISE').sedes).toBe('ilimitadas')
  })

  it('falls back to PROFESIONAL for unknown plan', () => {
    const d = getPlanDetails('UNKNOWN')
    expect(d.sedes).toBe('3 sedes')
  })
})
