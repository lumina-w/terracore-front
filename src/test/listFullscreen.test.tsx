import { describe, it, expect, afterEach, vi } from 'vitest'
import { act, render, screen, fireEvent } from '@testing-library/react'

vi.mock('@/components/shared/ScopeBadge', () => ({ ScopeBadge: () => null }))

import { ModuleActions } from '@/components/molecules/module-actions'
import { ListPanel, ListPanelFooter, ListPanelHeader } from '@/components/shared/ListPanel'
import { PageHeader } from '@/components/molecules/page-header'
import { PageTabs } from '@/components/molecules/page-tabs'
import { Segment } from '@/components/molecules/segmented'

const isOn = () => document.documentElement.hasAttribute('data-list-fullscreen')
const OPEN = 'Ver la tabla en pantalla completa'
const CLOSE = 'Salir de pantalla completa'

function Page({ centered = false }: { centered?: boolean }) {
  return (
    <main>
      <PageHeader
        title="Registro de animales"
        subtitle="Cada animal de tu finca."
        actions={
          <ModuleActions
            hasActiveFilter={false}
            onClearFilters={() => {}}
            onImport={() => {}}
            onExport={() => {}}
            createLabel="Nuevo animal"
            onCreate={() => {}}
          />
        }
      />
      <ListPanel>
        <ListPanelHeader centered={centered}>
          <div>Buscar</div>
          {centered && <div>Pestañas</div>}
          <div data-testid="chips">Chips</div>
        </ListPanelHeader>
        <table>
          <tbody>
            <tr>
              <td>BOV-001</td>
            </tr>
          </tbody>
        </table>
      </ListPanel>
    </main>
  )
}

async function flush() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0))
  })
}

afterEach(async () => {
  const off = screen.queryByRole('button', { name: CLOSE })
  if (off) fireEvent.click(off)
  await flush()
})

describe('list full screen', () => {
  it.each([false, true])(
    'puts the toggle in the top right corner of the panel, after the chips (centered: %s)',
    (centered) => {
      render(<Page centered={centered} />)
      const toggle = screen.getByRole('button', { name: OPEN })
      const chips = screen.getByTestId('chips')
      // Same group as the last one of the bar, right after it.
      expect(toggle.parentElement).toBe(chips.parentElement)
      expect(chips.nextElementSibling).toBe(toggle)
      // Not among the header actions.
      expect(screen.getByText('Nuevo animal').closest('[data-list-panel]')).toBeNull()
    },
  )

  it('toggles and keeps only the header and the panel marked', () => {
    const { container } = render(<Page />)
    fireEvent.click(screen.getByRole('button', { name: OPEN }))

    expect(isOn()).toBe(true)
    expect(screen.getByRole('button', { name: CLOSE })).toHaveAttribute('aria-pressed', 'true')
    const kept = container.querySelectorAll('[data-fs-keep]')
    expect(kept).toHaveLength(2)
    expect(kept[0]).toHaveTextContent('Registro de animales')
    expect(kept[0]).toHaveTextContent('Nuevo animal')
    expect(kept[1]).toHaveTextContent('BOV-001')

    fireEvent.click(screen.getByRole('button', { name: CLOSE }))
    expect(isOn()).toBe(false)
  })

  it('leaves full screen with Escape', () => {
    render(<Page />)
    fireEvent.click(screen.getByRole('button', { name: OPEN }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(isOn()).toBe(false)
  })

  it('ends when the page leaves, but not when a tab swaps the panel', async () => {
    const { rerender, unmount } = render(<Page />)
    fireEvent.click(screen.getByRole('button', { name: OPEN }))

    // A tab switch: the panel unmounts and another one mounts in the same render.
    rerender(
      <main>
        <ListPanel>
          <p>Otra pestaña</p>
        </ListPanel>
      </main>,
    )
    await flush()
    expect(isOn()).toBe(true)

    unmount()
    await flush()
    expect(isOn()).toBe(false)
  })
})

describe('ListPanel slots', () => {
  it('lays toolbar, content and footer in that order, the footer outside the content', () => {
    const { container } = render(
      <ListPanel
        toolbar={
          <ListPanelHeader>
            <div>Buscar</div>
            <div>Chips</div>
          </ListPanelHeader>
        }
        footer={<nav aria-label="Paginación">1 de 3</nav>}
      >
        <table>
          <tbody>
            <tr>
              <td>BOV-001</td>
            </tr>
          </tbody>
        </table>
      </ListPanel>,
    )
    const panel = container.querySelector('[data-list-panel]')!
    const [toolbar, body, footer] = Array.from(panel.children)
    expect(toolbar).toHaveTextContent('Buscar')
    expect(toolbar.querySelector('button')).toHaveAccessibleName(OPEN)
    expect(body).toHaveAttribute('data-list-body')
    expect(body).toHaveTextContent('BOV-001')
    expect(body).not.toHaveTextContent('1 de 3')
    expect(footer).toHaveAttribute('data-list-footer')
    expect(footer).toHaveTextContent('1 de 3')
  })

  it('keeps the footer box empty (and hidden) without a footer', () => {
    const { container } = render(
      <ListPanel>
        <p>Sin registros</p>
      </ListPanel>,
    )
    const footer = container.querySelector('[data-list-footer]')!
    expect(footer).toBeEmptyDOMElement()
    expect(footer).toHaveClass('empty:hidden')
  })

  it('takes a pagination from inside the content with ListPanelFooter', () => {
    const { container } = render(
      <ListPanel>
        <section>
          <p>Movimientos</p>
          <ListPanelFooter>
            <nav aria-label="Paginación">2 de 4</nav>
          </ListPanelFooter>
        </section>
      </ListPanel>,
    )
    const body = container.querySelector('[data-list-body]')!
    const footer = container.querySelector('[data-list-footer]')!
    expect(body).not.toHaveTextContent('2 de 4')
    expect(footer).toHaveTextContent('2 de 4')
  })

  it('places module actions in a top-right ear above the panel', () => {
    const { container } = render(
      <ListPanel
        actions={
          <ModuleActions
            hasActiveFilter={false}
            onClearFilters={() => {}}
            onImport={() => {}}
            onExport={() => {}}
            createLabel="Agregar animal"
            onCreate={() => {}}
          />
        }
        toolbar={
          <ListPanelHeader centered>
            <div>Buscar</div>
            <div>Pestañas</div>
            <div>Chips</div>
          </ListPanelHeader>
        }
      >
        <p>Tabla</p>
      </ListPanel>,
    )
    const tabsRow = container.querySelector('[data-list-tabs]')!
    const actionsEar = tabsRow.querySelector('[data-list-actions-ear]')!
    const tabEar = tabsRow.querySelector('[data-list-tab-ear]')!
    const panel = container.querySelector('[data-list-panel]')!
    expect(actionsEar).toHaveClass('lg:row-start-1', 'lg:col-start-3', 'lg:justify-self-end')
    expect(actionsEar).toHaveTextContent('Limpiar filtros')
    expect(actionsEar).toHaveTextContent('Importar/Exportar')
    expect(actionsEar).toHaveTextContent('Agregar animal')
    expect(tabEar).toHaveClass('lg:row-start-1', 'lg:col-start-1', 'lg:justify-self-start')
    expect(panel).toHaveClass('lg:rounded-tr-none')
  })
})

describe('PageTabs', () => {
  it('stays with the page header on full screen, so the section can be switched there', () => {
    const onChange = vi.fn()
    const { container } = render(
      <PageTabs ariaLabel="Secciones de finanzas" value="ventas" onValueChange={onChange}>
        <Segment value="resumen">Resumen</Segment>
        <Segment value="ventas">Ventas</Segment>
      </PageTabs>,
    )
    expect(container.firstElementChild).toHaveAttribute('data-fs-keep', 'tabs')
    fireEvent.click(screen.getByRole('tab', { name: 'Resumen' }))
    expect(onChange).toHaveBeenCalledWith('resumen')
  })
})
