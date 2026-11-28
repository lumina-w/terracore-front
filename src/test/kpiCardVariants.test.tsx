import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { KpiCard } from '@/components/molecules/kpi-card'

// KpiCard is the only summary card: these are the variants the module summaries rely on.
describe('KpiCard variants', () => {
  it('works as a filter toggle and reports its state', async () => {
    const toggle = vi.fn()
    const { rerender } = render(
      <KpiCard label="Bueno" value={4} icon={<svg />} pressed={false} onClick={toggle} />,
    )
    const card = screen.getByRole('button', { name: /Bueno/ })
    expect(card).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(card)
    expect(toggle).toHaveBeenCalledTimes(1)
    rerender(<KpiCard label="Bueno" value={4} icon={<svg />} pressed onClick={toggle} />)
    expect(screen.getByRole('button', { name: /Bueno/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('renders a body without a figure', () => {
    render(
      <KpiCard label="Estado de salud" icon={<svg />}>
        <div role="img" aria-label="Distribución" />
      </KpiCard>,
    )
    expect(screen.getByRole('img', { name: 'Distribución' })).toBeInTheDocument()
    expect(document.querySelector('.tc-kpi')).toBeNull()
  })

  it('never paints a card in a brand colour', () => {
    const { container } = render(
      <KpiCard label="Vacunas vencidas" value={2} icon={<svg />} tone="accent" />,
    )
    expect(container.firstElementChild).toHaveClass('bg-white')
    expect(container.firstElementChild).not.toHaveClass('bg-accent-50')
  })

  it('keeps success white unless asked to tint it', () => {
    const { container, rerender } = render(
      <KpiCard label="Producción" value={5} icon={<svg />} tone="success" />,
    )
    expect(container.firstElementChild).toHaveClass('bg-white')
    rerender(<KpiCard label="Producción" value={5} icon={<svg />} tone="success" tinted />)
    expect(container.firstElementChild).toHaveClass('bg-success-100')
  })

  it('can hide its icon on a phone', () => {
    render(<KpiCard label="Ítems" value={1} icon={<svg data-testid="i" />} hideIconOnMobile />)
    expect(screen.getByTestId('i').parentElement).toHaveClass('max-md:hidden')
  })

  it('drops children when the card is a button, so no control nests in it', () => {
    render(
      <KpiCard label="Animales" value={3} icon={<svg />} onClick={vi.fn()}>
        <button type="button">Dentro</button>
      </KpiCard>,
    )
    expect(screen.queryByRole('button', { name: 'Dentro' })).toBeNull()
  })
})
