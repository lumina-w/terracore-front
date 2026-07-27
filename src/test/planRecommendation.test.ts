import { describe, it, expect } from 'vitest'
import { recommendPlanByUsage, getPlanDetails } from '@/lib/planRecommendation'

describe('recommendPlanByUsage', () => {
  it('returns SEMILLA for 1 site, 5 or fewer users', () => {
    expect(recommendPlanByUsage(1, 1)).toBe('SEMILLA')
    expect(recommendPlanByUsage(5, 1)).toBe('SEMILLA')
  })

  it('returns SEMILLA before any facility is registered', () => {
    // sites === 0 used to fall through to ENTERPRISE, reading a brand new
    // tenant as one that had outgrown every plan.
    expect(recommendPlanByUsage(3, 0)).toBe('SEMILLA')
  })

  it('returns PROFESIONAL above Semilla and up to both of its ceilings', () => {
    expect(recommendPlanByUsage(6, 1)).toBe('PROFESIONAL')
    expect(recommendPlanByUsage(10, 5)).toBe('PROFESIONAL')
  })

  it('returns PROFESIONAL for the sites Semilla cannot hold', () => {
    // Two or three sites used to land on ENTERPRISE, because the sites side was
    // compared against `=== 1` and nothing caught the rest.
    expect(recommendPlanByUsage(3, 2)).toBe('PROFESIONAL')
    expect(recommendPlanByUsage(5, 3)).toBe('PROFESIONAL')
    expect(recommendPlanByUsage(3, 4)).toBe('PROFESIONAL')
  })

  it('holds Profesional at exactly its ceilings', () => {
    expect(recommendPlanByUsage(10, 1)).toBe('PROFESIONAL')
    expect(recommendPlanByUsage(1, 5)).toBe('PROFESIONAL')
  })

  it('returns ENTERPRISE one user over the Profesional ceiling', () => {
    expect(recommendPlanByUsage(11, 1)).toBe('ENTERPRISE')
    expect(recommendPlanByUsage(50, 5)).toBe('ENTERPRISE')
  })

  it('returns ENTERPRISE one site over the Profesional ceiling', () => {
    expect(recommendPlanByUsage(1, 6)).toBe('ENTERPRISE')
  })

  it('returns ENTERPRISE when either ceiling breaks, not only both', () => {
    // Many users on few sites, and few users on many sites. Each one alone is
    // enough: the plan has to hold the whole operation, not half of it.
    expect(recommendPlanByUsage(12, 2)).toBe('ENTERPRISE')
    expect(recommendPlanByUsage(2, 12)).toBe('ENTERPRISE')
  })
})

describe('getPlanDetails', () => {
  it('returns details for known plans', () => {
    expect(getPlanDetails('SEMILLA').sedes).toBe('1 sede')
    expect(getPlanDetails('PROFESIONAL').sedes).toBe('5 sedes')
    expect(getPlanDetails('ENTERPRISE').sedes).toBe('ilimitadas')
  })

  // The quotas the landing sells for Profesional. They used to read 3 and 15,
  // which is what the upgrade modal showed the user.
  it('quotes the same Profesional quotas the landing sells', () => {
    expect(getPlanDetails('PROFESIONAL').sedes).toBe('5 sedes')
    expect(getPlanDetails('PROFESIONAL').usuarios).toBe('hasta 10 usuarios')
  })

  it('falls back to PROFESIONAL for unknown plan', () => {
    const d = getPlanDetails('UNKNOWN')
    expect(d.sedes).toBe('5 sedes')
  })
})
