import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ModalFrame } from '@/components/molecules/modal-frame'
import { ModalShell } from '@/components/molecules/modal-shell'

// Modals close with a text button (Cancelar, Cerrar), the backdrop or Escape:
// never a top-right X. The dismiss button of StatusBanner is not a modal's.
const SOURCES = import.meta.glob(
  ['/src/**/*.tsx', '!/src/test/**', '!/src/components/ui/status-banner.tsx'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
) as Record<string, string>

describe('modals have no X', () => {
  it('no source draws a "Cerrar" icon button', () => {
    const offenders = Object.entries(SOURCES)
      .filter(([, src]) => /<IconButton[^>]*aria-label="Cerrar( ventana)?"/.test(src))
      .map(([file]) => file)
    expect(offenders).toEqual([])
  })

  it('ModalFrame without a footer closes with a Cerrar text button and Escape', () => {
    const onClose = vi.fn()
    render(
      <ModalFrame title="Detalle" onClose={onClose}>
        <p>Cuerpo</p>
      </ModalFrame>,
    )
    expect(screen.queryByRole('button', { name: /cerrar ventana/i })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('Escape closes only the modal on top', () => {
    const outer = vi.fn()
    const inner = vi.fn()
    const { rerender } = render(
      <ModalShell icon="pencil" title="Editar" onClose={outer} footer={null}>
        <p>Form</p>
      </ModalShell>,
    )
    rerender(
      <>
        <ModalShell icon="pencil" title="Editar" onClose={outer} footer={null}>
          <p>Form</p>
        </ModalShell>
        <ModalShell icon="trash-2" title="Confirmar" onClose={inner} footer={null}>
          <p>Seguro</p>
        </ModalShell>
      </>,
    )
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(inner).toHaveBeenCalledTimes(1)
    expect(outer).not.toHaveBeenCalled()
  })
})
