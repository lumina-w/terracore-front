import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useToast } from '@/hooks/useToast'
import { TOAST_MS, toast } from '@/lib/toast'

function Page() {
  const showToast = useToast()
  return (
    <>
      <button onClick={() => showToast('Animal Lola agregado')}>ok</button>
      <button onClick={() => showToast('No se pudo guardar', 'error')}>err</button>
    </>
  )
}

describe('Toaster', () => {
  afterEach(() => vi.useRealTimers())

  it('shows a toast with no provider, at the end of body, above every modal', async () => {
    render(
      <div className="fixed inset-0 z-[500]">
        <Page />
      </div>,
    )
    act(() => screen.getByText('ok').click())
    const item = await screen.findByRole('status')
    expect(item).toHaveTextContent('Animal Lola agregado')
    const layer = item.parentElement!
    expect(layer.className).toContain('z-[1000]')
    expect(layer.className).toContain('top-4')
    expect(layer.className).toContain('right-4')
    // Its own root sits after the page, outside the modal's stacking context.
    expect(document.body.lastElementChild).toContainElement(item)
  })

  it('marks errors as alerts', async () => {
    render(<Page />)
    act(() => screen.getByText('err').click())
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar')
  })

  it('hides itself after its time and does not stack the same message twice', () => {
    vi.useFakeTimers()
    act(() => {
      toast('Nota guardada')
      toast('Nota guardada')
    })
    expect(screen.getAllByText('Nota guardada')).toHaveLength(1)
    act(() => vi.advanceTimersByTime(TOAST_MS + 1))
    expect(screen.queryByText('Nota guardada')).toBeNull()
  })

  it('keeps different messages stacked, newest last, up to three', () => {
    act(() => ['a', 'b', 'c', 'd'].forEach((t) => toast(t)))
    expect(screen.queryByText('a')).toBeNull()
    expect(screen.getAllByRole('status').map((n) => n.textContent)).toEqual(['b', 'c', 'd'])
  })
})
