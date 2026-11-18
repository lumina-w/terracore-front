import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ModuleActions } from '@/components/molecules/module-actions'
import { useTabActions, type TabCreateAction } from '@/hooks/useTabActions'

// The create button waits for an active facility and a location; this account has both.
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({ facilities: [{ id: 'f1', is_active: true }], loading: false }),
}))
vi.mock('@/hooks/useLocations', () => ({
  useLocations: () => ({ all: [{ id: 'l1' }], loading: false }),
}))

type Tab = 'ventas' | 'gastos' | 'resumen'

function Header({ tab, actions }: { tab: Tab; actions: Partial<Record<Tab, TabCreateAction>> }) {
  const tabActions = useTabActions(tab, actions)
  return <ModuleActions showScope={false} {...tabActions} />
}

const fold = (container: HTMLElement) =>
  container.querySelector('[data-module-actions]') as HTMLElement

describe('useTabActions + ModuleActions', () => {
  const onSale = vi.fn()
  const onExpense = vi.fn()
  const actions = {
    ventas: { label: 'Nueva venta', icon: 'hand-coins', onCreate: onSale },
    gastos: { label: 'Nuevo gasto', icon: 'receipt', onCreate: onExpense },
  }

  it('shows the create button of the active tab, without filters, and swaps it with the tab', async () => {
    const { rerender, container } = render(<Header tab="ventas" actions={actions} />)
    expect(screen.queryByRole('button', { name: /limpiar filtros/i })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Nueva venta' }))
    expect(onSale).toHaveBeenCalled()

    rerender(<Header tab="gastos" actions={actions} />)
    rerender(<Header tab="ventas" actions={actions} />)
    rerender(<Header tab="gastos" actions={actions} />)
    expect(fold(container).dataset.visible).toBe('true')
    // One icon per button, however many times the tab changed.
    expect(fold(container).querySelectorAll('svg')).toHaveLength(1)
    await userEvent.click(screen.getByRole('button', { name: 'Nuevo gasto' }))
    expect(onExpense).toHaveBeenCalled()
  })

  it('folds away on a tab without actions, keeping the last button while it folds', () => {
    const { rerender, container } = render(<Header tab="gastos" actions={actions} />)
    rerender(<Header tab="resumen" actions={actions} />)
    expect(fold(container).dataset.visible).toBe('false')
    expect(fold(container).textContent).toContain('Nuevo gasto')
  })

  it('disables the button when the tab says so, and leaves it out without permission', () => {
    const { rerender } = render(
      <Header tab="ventas" actions={{ ventas: { ...actions.ventas, disabled: true } }} />,
    )
    expect(screen.getByRole('button', { name: 'Nueva venta' })).toBeDisabled()
    rerender(
      <Header tab="gastos" actions={{ gastos: { label: 'Nuevo gasto', icon: 'receipt' } }} />,
    )
    expect(screen.queryByRole('button', { name: 'Nuevo gasto' })).toBeNull()
  })
})
