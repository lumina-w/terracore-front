import { describe, expect, it } from 'vitest'
import { wasSeen } from '@/components/dashboard/activitySeen'

const base = {
  id: 'n1',
  type: 'animal_created',
  message: 'Animal creado',
  created_at: '2026-11-14T12:00:00.000Z',
  actor: null,
  metadata: {},
}

describe('wasSeen', () => {
  it('keeps an unread entry', () => {
    expect(wasSeen({ ...base, read: false, leida_at: null })).toBe(false)
  })

  it('keeps your own action, saved read at the moment it happened', () => {
    expect(wasSeen({ ...base, read: true, leida_at: '2026-11-14T12:00:00.004Z' })).toBe(false)
  })

  it('drops an entry read after it arrived', () => {
    expect(wasSeen({ ...base, read: true, leida_at: '2026-11-14T12:05:00.000Z' })).toBe(true)
  })
})
