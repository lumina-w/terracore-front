import { describe, it, expect } from 'vitest'
import { isHerdAnimal } from '@/lib/localMetrics'

// The "Animales activos" KPI and the donut both count `isHerdAnimal`, so their
// totals match: given de baja (sold, dead, other) or dead animals are in neither.
describe('isHerdAnimal', () => {
  it('keeps only live animals still in the farm', () => {
    const rows = [
      { exit_reason: null, health_status: 'sano' },
      { exit_reason: null, health_status: 'enfermo' },
      { exit_reason: 'venta', health_status: 'sano' },
      { exit_reason: 'muerte', health_status: 'fallecido' },
      { exit_reason: 'otro', health_status: 'sano' },
      { exit_reason: null, health_status: 'fallecido' },
    ]
    expect(rows.filter(isHerdAnimal)).toHaveLength(2)
  })
})
