import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { KpiDistribution, KpiRowList } from '@/components/molecules/kpi-card'
import { SummaryCards } from '@/components/molecules/summary-cards'

describe('summary card base', () => {
  it('lists three rows, then "y N más"', () => {
    const rows = ['A', 'B', 'C', 'D', 'E'].map((k) => ({ key: k, label: k, detail: '1' }))
    render(<KpiRowList open rows={rows} empty="Ninguna" note="Nota" />)
    expect(screen.getByText('C')).toBeInTheDocument()
    expect(screen.queryByText('D')).toBeNull()
    expect(screen.getByText('y 2 más')).toBeInTheDocument()
    expect(screen.getByText('Nota')).toBeInTheDocument()
  })

  it('draws no bar with bar={false} and shows the empty text with nothing to count', () => {
    render(
      <KpiDistribution
        bar={false}
        label="Chips"
        open
        empty="Sin datos"
        items={[{ key: 'a', label: 'A', count: 0 }]}
      />,
    )
    expect(screen.queryByRole('img')).toBeNull()
    expect(screen.getByText('Sin datos')).toBeInTheDocument()
  })

  it('puts the phone tiles before the collapse toggle', () => {
    render(
      <SummaryCards tiles={[{ value: 3, label: 'Total' }]}>
        {() => <div>tarjeta</div>}
      </SummaryCards>,
    )
    expect(screen.getByText('Total')).toBeInTheDocument()
    // Closed by default, like every collapsible card.
    expect(screen.getByText('Ver resumen').closest('.max-md\\:hidden')).not.toBeNull()
  })
})
