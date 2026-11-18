import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useModalHistory } from '@/hooks/useModalHistory'

type M =
  | { kind: 'detail'; row: { _uuid: string } }
  | { kind: 'edit'; row: { _uuid: string } }
  | { kind: 'exit'; row: { _uuid: string } }
  | { kind: 'delete'; row: { _uuid: string } }
  | { kind: 'new' }

const lola = { _uuid: 'a1' }

function setup() {
  return renderHook(() => useModalHistory<M>())
}

describe('useModalHistory', () => {
  it('cancelling a modal opened from the info modal shows the info modal again', () => {
    const { result } = setup()
    act(() => result.current[1]({ kind: 'detail', row: lola }))
    act(() => result.current[1]({ kind: 'edit', row: lola }))
    expect(result.current[0]?.kind).toBe('edit')
    act(() => result.current[1](null))
    expect(result.current[0]).toEqual({ kind: 'detail', row: lola })
    act(() => result.current[1](null))
    expect(result.current[0]).toBeNull()
  })

  it('a finished action goes back to the info modal, past the forms in between', () => {
    const { result } = setup()
    act(() => result.current[1]({ kind: 'detail', row: lola }))
    act(() => result.current[1]({ kind: 'edit', row: lola }))
    act(() => result.current[1]({ kind: 'exit', row: lola }))
    act(() => result.current[2]())
    expect(result.current[0]).toEqual({ kind: 'detail', row: lola })
  })

  it('cancelling a form opened from another form goes back to that form', () => {
    const { result } = setup()
    act(() => result.current[1]({ kind: 'detail', row: lola }))
    act(() => result.current[1]({ kind: 'edit', row: lola }))
    act(() => result.current[1]({ kind: 'exit', row: lola }))
    act(() => result.current[1](null))
    expect(result.current[0]?.kind).toBe('edit')
  })

  it('after a delete it does not reopen the info of the deleted record', () => {
    const { result } = setup()
    act(() => result.current[1]({ kind: 'detail', row: lola }))
    act(() => result.current[1]({ kind: 'delete', row: lola }))
    act(() => result.current[2]())
    expect(result.current[0]).toBeNull()
  })

  it('a form opened from the list closes for good', () => {
    const { result } = setup()
    act(() => result.current[1]({ kind: 'new' }))
    act(() => result.current[2]())
    expect(result.current[0]).toBeNull()
  })

  it('the same modal on the same record replaces itself instead of stacking', () => {
    const { result } = setup()
    act(() => result.current[1]({ kind: 'detail', row: lola }))
    act(() => result.current[1]({ kind: 'detail', row: { ...lola } }))
    act(() => result.current[1](null))
    expect(result.current[0]).toBeNull()
  })
})
