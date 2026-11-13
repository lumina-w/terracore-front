import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { installMotion, kindOf } from '@/lib/motion'
import { CancelButton, DeleteButton, SaveButton } from '@/components/ui/action-buttons'
import { ListSkeleton, PageSkeleton } from '@/components/ui/skeleton'

const el = (cls: string, style = '') => {
  const d = document.createElement('div')
  d.className = cls
  if (style) d.setAttribute('style', style)
  return d
}

describe('kindOf', () => {
  it('tells overlays and popovers apart from in-flow content', () => {
    expect(kindOf(el('fixed inset-0 bg-primary-900/40'))).toBe('overlay')
    expect(kindOf(el('absolute top-full shadow-lg'))).toBe('floating')
    expect(kindOf(el('bg-white animate-tc-fade-up', 'position: fixed'))).toBe('floating')
    expect(kindOf(el('flex flex-col animate-tc-fade-up'))).toBeNull()
    expect(kindOf(el('absolute size-2 rounded-pill'))).toBeNull()
    const opted = el('fixed inset-0')
    opted.setAttribute('data-tc-static', '')
    expect(kindOf(opted)).toBeNull()
  })
})

describe('installMotion', () => {
  let finish: () => void
  let uninstall: () => void
  const animate = vi.fn()

  beforeEach(() => {
    let resolve!: () => void
    const finished = new Promise<void>((r) => (resolve = r))
    finish = resolve
    animate.mockReset().mockReturnValue({ finished })
    Element.prototype.animate = animate as unknown as Element['animate']
    uninstall = installMotion()
  })

  afterEach(() => {
    uninstall()
    delete (Element.prototype as { animate?: unknown }).animate
    document.body.innerHTML = ''
  })

  it('fades a modal in, and keeps an inert copy of it on screen until it has faded out', async () => {
    const overlay = el('fixed inset-0')
    overlay.appendChild(el('rounded-2xl'))
    document.body.appendChild(overlay)
    await Promise.resolve()
    expect(animate).toHaveBeenCalledTimes(2)

    overlay.remove()
    await Promise.resolve()
    expect(overlay.isConnected).toBe(true)
    expect(overlay.inert).toBe(true)
    expect(overlay.getAttribute('aria-hidden')).toBe('true')

    finish()
    await new Promise((r) => setTimeout(r, 0))
    expect(overlay.isConnected).toBe(false)
  })

  it('leaves in-flow content alone', async () => {
    const panel = el('flex flex-col')
    document.body.appendChild(panel)
    panel.remove()
    await Promise.resolve()
    expect(animate).not.toHaveBeenCalled()
    expect(panel.isConnected).toBe(false)
  })
})

describe('shared action buttons', () => {
  it('say the same thing with the same icon everywhere', () => {
    render(
      <>
        <SaveButton />
        <DeleteButton />
        <CancelButton />
        <SaveButton>Guardar animal</SaveButton>
      </>,
    )
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toHaveClass('bg-primary')
    expect(screen.getByRole('button', { name: 'Eliminar' })).toHaveClass('text-destructive-900')
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveClass('bg-white')
    expect(screen.getByRole('button', { name: 'Guardar animal' })).toBeInTheDocument()
  })

  it('shows a busy delete as loading', () => {
    render(<DeleteButton loading />)
    expect(screen.getByRole('button', { name: 'Eliminar' })).toBeDisabled()
  })
})

describe('skeletons', () => {
  it('announce what is loading while drawing only gray blocks', () => {
    render(
      <>
        <PageSkeleton label="Cargando sedes…" />
        <ListSkeleton rows={2} label="Cargando accesos…" />
      </>,
    )
    const [page, list] = screen.getAllByRole('status')
    expect(page).toHaveTextContent('Cargando sedes…')
    expect(page).toHaveAttribute('aria-busy', 'true')
    expect(list.querySelectorAll('.tc-skeleton').length).toBeGreaterThan(0)
  })
})
