import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { KpiCard } from '@/components/molecules/kpi-card'
import { TextAction } from '@/components/ui/text-action'

describe('KpiCard with a link', () => {
  it('shows the link at the top and the icon after the figures', async () => {
    const go = vi.fn()
    const { container } = render(
      <KpiCard
        label="Insumos disponibles"
        value="12"
        sub="ítems en stock"
        icon={<svg data-testid="kpi-icon" />}
        onClick={go}
        action={<TextAction onClick={go}>Ver insumos</TextAction>}
      />,
    )
    const link = screen.getByRole('button', { name: 'Ver insumos' })
    const icon = screen.getByTestId('kpi-icon')
    // The link comes before the value and the icon after it, in reading order.
    const value = screen.getByText('12')
    expect(link.compareDocumentPosition(value) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(value.compareDocumentPosition(icon) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // Only the link is a button: no button nested inside another.
    expect(screen.getAllByRole('button')).toHaveLength(1)
    expect(container.firstElementChild?.tagName).toBe('DIV')
    await userEvent.click(link)
    expect(go).toHaveBeenCalledTimes(1)
  })

  it('stays a clickable card when it has no link', () => {
    render(<KpiCard label="Animales" value="3" icon={<svg />} onClick={vi.fn()} />)
    expect(screen.getByRole('button')).toHaveTextContent('Animales')
  })
})
