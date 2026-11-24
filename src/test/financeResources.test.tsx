import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ResourcesTab } from '@/features/finance/ResourcesTab'
import { visibleFinanceTabs } from '@/features/finance/tabs'

describe('finance resources tab', () => {
  it('shows the Recursos tab on every plan', () => {
    expect(visibleFinanceTabs('semilla').map((t) => t.key)).toContain('recursos')
    expect(visibleFinanceTabs('profesional').map((t) => t.key)).toContain('recursos')
    expect(visibleFinanceTabs('enterprise').map((t) => t.key)).toContain('recursos')
  })

  it('renders the module guide directly in the tab without PDF links', () => {
    render(<ResourcesTab planLevel="semilla" />)

    expect(screen.getAllByText(/Plan Semilla/).length).toBeGreaterThan(0)
    expect(screen.getByText('Tres cifras que conviene distinguir')).toBeInTheDocument()
    expect(screen.getByText('De dónde sale cada cifra')).toBeInTheDocument()
    expect(screen.getByText('Qué hace cada pestaña de Finanzas')).toBeInTheDocument()
    expect(screen.getByText('Fórmulas y reglas de cálculo')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /descargar pdf/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /ver guía/i })).not.toBeInTheDocument()
  })

  it('adapts sources and formula groups to the active plan', () => {
    const { rerender } = render(<ResourcesTab planLevel="semilla" />)

    expect(screen.queryByText('Compras')).not.toBeInTheDocument()
    expect(screen.queryByText('Pérdidas')).not.toBeInTheDocument()
    expect(screen.queryByText('Finanzas > Compras')).not.toBeInTheDocument()
    expect(screen.queryByText('Finanzas > Pérdidas')).not.toBeInTheDocument()
    expect(screen.queryByText('Rentabilidad, compras y proveedores')).not.toBeInTheDocument()

    rerender(<ResourcesTab planLevel="profesional" />)
    expect(screen.getAllByText('Finanzas > Compras').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Herramientas').length).toBeGreaterThan(0)
    expect(screen.getByText('Rentabilidad, compras y proveedores')).toBeInTheDocument()
    // Pérdidas is sold from Profesional.
    expect(screen.getAllByText('Finanzas > Pérdidas').length).toBeGreaterThan(0)

    rerender(<ResourcesTab planLevel="enterprise" />)
    expect(screen.getAllByText('Finanzas > Pérdidas').length).toBeGreaterThan(0)
  })

  it('toggles formula groups open and closed', async () => {
    const user = userEvent.setup()
    render(<ResourcesTab planLevel="semilla" />)

    const toggle = screen.getAllByRole('button', { name: /¿cómo se calcula\?/i })[0]
    expect(toggle).toHaveAttribute('aria-expanded', 'false')

    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
  })
})
