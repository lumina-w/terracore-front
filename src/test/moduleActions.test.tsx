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

  it('disables import and create buttons on a secondary tab instead of hiding them', () => {
    render(<ModuleActions {...props} actionsVisible={false} />)
    expect(screen.queryByText('Todas las sedes')).toBeNull()
    expect(screen.getByRole('button', { name: /Nuevo insumo/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Importar/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Limpiar filtros' })).toBeInTheDocument()
    const group = document.querySelector('[data-module-actions]')!
    expect(group).toHaveAttribute('data-visible', 'false')
    expect(group).not.toHaveAttribute('inert')
  })

  it('keeps clear filters and export enabled while disabling import and create on a secondary tab', () => {
    const onExport = vi.fn()
    render(
      <ModuleActions
        {...props}
        onExport={onExport}
        persistClearFilters
        persistExport
        actionsVisible={false}
      />,
    )

    expect(screen.getByRole('button', { name: 'Limpiar filtros' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Importar\/Exportar/ })).toBeEnabled()
    expect(screen.getByRole('button', { name: /Nuevo insumo/ })).toBeDisabled()
    expect(document.querySelector('[data-module-actions]')).toHaveAttribute('data-visible', 'false')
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
