import { act, render, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useEscapeToClose } from '@/hooks/useEscapeToClose'

function Layer({ onClose }: { onClose: () => void }) {
  useEscapeToClose(onClose)
  return <div>modal</div>
}

const tick = () => act(() => new Promise((r) => setTimeout(r, 0)))

describe('the back button with a modal open', () => {
  it('closes the modal on top instead of leaving the page', async () => {
    const before = window.history.length
    const outer = vi.fn()
    const inner = vi.fn()
    const { rerender } = render(
      <>
        <Layer onClose={outer} />
        <Layer onClose={inner} />
      </>,
    )
    await tick()
    // One guard entry for any number of open modals.
    expect(window.history.length).toBe(before + 1)

    act(() => window.history.back())
    await waitFor(() => expect(inner).toHaveBeenCalledOnce())
    expect(outer).not.toHaveBeenCalled()

    // The inner one closed; the outer one gets the guard back for the next press.
    rerender(<Layer onClose={outer} />)
    await tick()
    act(() => window.history.back())
    await waitFor(() => expect(outer).toHaveBeenCalledOnce())
  })

  it('takes its guard entry back when the modal closes with a button', async () => {
    const { unmount } = render(<Layer onClose={() => {}} />)
    await tick()
    expect(window.history.state?.tcModalGuard).toBe(true)
    unmount()
    await tick()
    await waitFor(() => expect(window.history.state?.tcModalGuard).toBeUndefined())
  })
})
