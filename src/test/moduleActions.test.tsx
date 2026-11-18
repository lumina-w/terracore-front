import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ModuleActions } from '@/components/molecules/module-actions'

vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({ activeFacility: null }),
  useFacilityChoice: () => true,
}))

const props = {
  onClearFilters: () => {},
  hasActiveFilter: false,
  onImport: () => {},
  createLabel: 'Nuevo insumo',
  onCreate: () => {},
}

describe('ModuleActions on a secondary tab', () => {
  it('shows the buttons on the main tab', () => {
    render(<ModuleActions {...props} />)
    expect(screen.getByRole('button', { name: /Nuevo insumo/ })).toBeInTheDocument()
    expect(document.querySelector('[data-module-actions]')).toHaveAttribute('data-visible', 'true')
  })

  it('folds the buttons away but keeps the scope badge', () => {
    render(<ModuleActions {...props} actionsVisible={false} />)
    expect(screen.getByText('Todas las sedes')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Nuevo insumo/ })).toBeNull()
    const group = document.querySelector('[data-module-actions]')!
    expect(group).toHaveAttribute('data-visible', 'false')
    expect(group).toHaveAttribute('inert')
    expect(group.className).toContain('transition-')
  })

  it('brings in the selection delete between Limpiar filtros and Importar', () => {
    const onDelete = vi.fn()
    const { rerender } = render(
      <ModuleActions
        {...props}
        selectedCount={0}
        onDeleteSelected={onDelete}
        itemLabel={['insumo', 'insumos']}
      />,
    )
    const fold = document.querySelector('[data-selection-delete]')!
    expect(fold).toHaveAttribute('data-visible', 'false')
    expect(fold).toHaveAttribute('inert')

    rerender(
      <ModuleActions
        {...props}
        selectedCount={3}
        onDeleteSelected={onDelete}
        itemLabel={['insumo', 'insumos']}
      />,
    )
    expect(fold).toHaveAttribute('data-visible', 'true')
    const names = screen.getAllByRole('button').map((b) => b.textContent)
    const del = names.indexOf('Eliminar 3 insumos')
    expect(del).toBe(names.indexOf('Limpiar filtros') + 1)
    expect(names[del + 1]).toMatch(/Importar/)
    screen.getByRole('button', { name: 'Eliminar 3 insumos' }).click()
    expect(onDelete).toHaveBeenCalled()

    // Folding away it keeps the last count instead of "Eliminar 0".
    rerender(
      <ModuleActions
        {...props}
        selectedCount={0}
        onDeleteSelected={onDelete}
        itemLabel={['insumo', 'insumos']}
      />,
    )
    expect(fold).toHaveAttribute('data-visible', 'false')
    expect(fold.textContent).toBe('Eliminar 3 insumos')
  })

  it('has no selection delete without permission', () => {
    render(<ModuleActions {...props} selectedCount={2} />)
    expect(document.querySelector('[data-selection-delete]')).toBeNull()
  })
})
