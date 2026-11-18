import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'

const ensure = vi.fn(async (_f: string, name: string) => name)
vi.mock('@/hooks/useLocations', () => ({ useLocations: () => ({ ensure }) }))

import { useImportLocations } from '@/hooks/useImportLocations'

describe('useImportLocations', () => {
  it('adds each place of each facility once, skipping rows without one', async () => {
    const { result } = renderHook(() => useImportLocations())
    await result.current([
      { facility: 'f1', location: 'Potrero 1' },
      { facility: 'f1', location: ' potrero 1 ' },
      { facility: 'f2', location: 'Potrero 1' },
      { facility: 'f1', location: '' },
      { facility: null, location: 'Corral' },
    ])
    expect(ensure.mock.calls).toEqual([
      ['f1', 'Potrero 1'],
      ['f2', 'Potrero 1'],
    ])
  })
})
