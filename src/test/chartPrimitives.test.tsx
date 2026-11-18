import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { ChartLegend } from '@/components/molecules/chart-legend'
import { KpiCard } from '@/components/molecules/kpi-card'
import { CustomSelect } from '@/components/shared/form-fields'
import { ChartSkeleton } from '@/components/ui/skeleton'
import { relativeTime } from '@/lib/dates'

const items = [
  { key: 'a', label: 'Bovino', color: '#111', value: 2, share: '67%' },
  { key: 'b', label: 'Ovino', color: '#222', value: 1, share: '33%' },
]

describe('ChartLegend', () => {
  it('fades every entry but the active one', () => {
    render(<ChartLegend items={items} activeKey="a" layout="list" />)
    expect(screen.getByText('Bovino').parentElement).not.toHaveClass('opacity-35')
    expect(screen.getByText('Ovino').parentElement).toHaveClass('opacity-35')
  })

  it('reports the hovered entry', () => {
    const onActiveChange = vi.fn()
    render(<ChartLegend items={items} onActiveChange={onActiveChange} />)
    fireEvent.mouseEnter(screen.getByText('Ovino').parentElement!)
    expect(onActiveChange).toHaveBeenLastCalledWith('b')
    fireEvent.mouseLeave(screen.getByText('Ovino').parentElement!)
    expect(onActiveChange).toHaveBeenLastCalledWith(null)
  })

  it('makes a selectable entry a link with its own name', () => {
    const onSelect = vi.fn()
    render(
      <ChartLegend
        selectRole="link"
        items={[{ ...items[0], onSelect, selectLabel: 'Ver 2 Bovino en Animales' }, items[1]]}
      />,
    )
    fireEvent.click(screen.getByRole('link', { name: 'Ver 2 Bovino en Animales' }))
    expect(onSelect).toHaveBeenCalledOnce()
    expect(screen.getAllByRole('link')).toHaveLength(1)
  })

  it('makes a toggle entry a pressed button', () => {
    render(
      <ChartLegend
        activeKey="a"
        items={items.map((i) => ({ ...i, onSelect: () => {}, selectLabel: `Resaltar ${i.label}` }))}
      />,
    )
    expect(screen.getByRole('button', { name: 'Resaltar Bovino' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Resaltar Ovino' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })
})

describe('KpiCard compact density', () => {
  it('renders the link and the tighter phone padding', () => {
    const onClick = vi.fn()
    const { container } = render(
      <KpiCard
        label="Insumos"
        value="3"
        icon={null}
        density="compact"
        link={{ label: 'Ver insumos', onClick }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Ver insumos' }))
    expect(onClick).toHaveBeenCalledOnce()
    expect(container.firstChild).toHaveClass('max-md:p-3.5')
  })
})

describe('chart helpers', () => {
  it('ChartSkeleton announces itself as loading', () => {
    render(<ChartSkeleton label="Cargando consumo…" />)
    expect(screen.getByRole('status')).toHaveTextContent('Cargando consumo…')
  })

  it('CustomSelect size sm is the short pill of a filter row', () => {
    render(
      <CustomSelect value="A" options={['A']} onChange={() => {}} ariaLabel="Lote" size="sm" />,
    )
    expect(screen.getByRole('button', { name: 'Lote' })).toHaveClass('h-8', 'rounded-full')
  })

  it('relativeTime says how long ago', () => {
    const now = Date.parse('2026-11-14T12:00:00Z')
    expect(relativeTime('2026-11-14T11:59:40Z', now)).toBe('Ahora mismo')
    expect(relativeTime('2026-11-14T11:55:00Z', now)).toBe('Hace 5 min')
    expect(relativeTime('2026-11-14T09:00:00Z', now)).toBe('Hace 3h')
    expect(relativeTime('2026-11-12T12:00:00Z', now)).toBe('Hace 2d')
  })
})
