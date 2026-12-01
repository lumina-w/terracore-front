import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { DetailModal } from '@/components/molecules/detail-modal'

function footerLabels() {
  const dialog = screen.getByRole('dialog')
  const footer = dialog.lastElementChild as HTMLElement
  return [...footer.querySelectorAll(':scope > button')].map((b) => b.textContent?.trim())
}

describe('DetailModal footer', () => {
  it('is Cerrar, Eliminar, Editar with Editar primary when there is nothing else', () => {
    render(
      <DetailModal
        icon={null}
        title="Lola"
        onClose={() => {}}
        onEdit={() => {}}
        onDelete={() => {}}
      >
        x
      </DetailModal>,
    )
    expect(footerLabels()).toEqual(['Cerrar', 'Eliminar', 'Editar'])
    expect(screen.getByRole('button', { name: /editar/i }).className).toContain('bg-primary')
    expect(screen.queryByRole('button', { name: /más acciones/i })).toBeNull()
  })

  it('moves extra actions into a primary Más acciones menu and runs the picked one', () => {
    const exit = vi.fn()
    const onClose = vi.fn()
    render(
      <DetailModal
        icon={null}
        title="Lola"
        onClose={onClose}
        onEdit={() => {}}
        onDelete={() => {}}
        moreActions={[
          { label: 'Registrar nacimiento', icon: 'baby', onClick: () => {} },
          { label: 'Dar de baja', icon: 'log-out', onClick: exit },
        ]}
      >
        x
      </DetailModal>,
    )
    expect(footerLabels()).toEqual(['Cerrar', 'Editar', 'Eliminar', 'Más acciones'])
    expect(screen.getByRole('button', { name: /^editar$/i }).className).not.toContain('bg-primary')
    const more = screen.getByRole('button', { name: /más acciones/i })
    expect(more).toHaveAttribute('aria-haspopup', 'menu')

    fireEvent.click(more)
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual([
      'Registrar nacimiento',
      'Dar de baja',
    ])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Dar de baja' }))
    expect(exit).toHaveBeenCalledOnce()
    expect(screen.queryByRole('menu')).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('shows a single action of the module as the primary button, with no menu', () => {
    const adjust = vi.fn()
    render(
      <DetailModal
        icon={null}
        title="Urea"
        onClose={() => {}}
        onEdit={() => {}}
        onDelete={() => {}}
        moreActions={[{ label: 'Ajustar stock', icon: 'arrow-up-down', onClick: adjust }]}
      >
        x
      </DetailModal>,
    )
    expect(footerLabels()).toEqual(['Cerrar', 'Editar', 'Eliminar', 'Ajustar stock'])
    expect(screen.queryByRole('button', { name: /más acciones/i })).toBeNull()
    const cta = screen.getByRole('button', { name: 'Ajustar stock' })
    expect(cta.className).toContain('bg-primary')
    fireEvent.click(cta)
    expect(adjust).toHaveBeenCalledOnce()
  })

  it('gives a destructive single action the red of Eliminar', () => {
    render(
      <DetailModal
        icon={null}
        title="Lola"
        onClose={() => {}}
        moreActions={[{ label: 'Dar de baja', icon: 'log-out', onClick: () => {}, danger: true }]}
      >
        x
      </DetailModal>,
    )
    expect(screen.getByRole('button', { name: 'Dar de baja' }).className).not.toContain(
      'bg-primary',
    )
  })

  it('closes the menu with Escape and leaves the modal open', () => {
    const onClose = vi.fn()
    render(
      <DetailModal
        icon={null}
        title="Lola"
        onClose={onClose}
        moreActions={[
          { label: 'Ajustar stock', icon: 'arrow-up-down', onClick: () => {} },
          { label: 'Ver historial', icon: 'history', onClick: () => {} },
        ]}
      >
        x
      </DetailModal>,
    )
    fireEvent.click(screen.getByRole('button', { name: /más acciones/i }))
    expect(screen.getByRole('menu')).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
  })

  it.each([
    ['below the button when there is room', 100, 'below'],
    [
      'above the button when a tall modal leaves no room under it',
      window.innerHeight - 40,
      'above',
    ],
  ])('opens the Más acciones menu %s', (_, top, where) => {
    render(
      <DetailModal
        icon={null}
        title="Lote"
        onClose={() => {}}
        onEdit={() => {}}
        moreActions={[
          { label: 'Registrar', icon: 'plus', onClick: () => {} },
          { label: 'Cerrar lote', icon: 'lock', onClick: () => {} },
        ]}
      >
        x
      </DetailModal>,
    )
    const more = screen.getByRole('button', { name: /más acciones/i })
    const rect = { top, bottom: top + 36, left: 400, right: 520, width: 120, height: 36 }
    more.getBoundingClientRect = () => ({ ...rect, x: rect.left, y: top, toJSON: () => rect })
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, value: 52 })
    try {
      fireEvent.click(more)
      const menuTop = parseFloat(screen.getByRole('menu').style.top)
      if (where === 'below') expect(menuTop).toBeGreaterThanOrEqual(rect.bottom)
      else expect(menuTop + 52).toBeLessThanOrEqual(rect.top)
    } finally {
      Object.defineProperty(HTMLElement.prototype, 'offsetHeight', original)
    }
  })
})
