import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { KpiCard } from '@/components/molecules/kpi-card'
import { DataTable } from '@/components/shared/DataTable'
import { InitialSkeletonProvider } from '@/components/ui/skeleton'

describe('initial component skeletons', () => {
  afterEach(() => vi.useRealTimers())

  it('shows a skeleton before a KPI whose data is already available', () => {
    vi.useFakeTimers()
    render(
      <InitialSkeletonProvider>
        <KpiCard label="Animales" value={3} icon={null} />
      </InitialSkeletonProvider>,
    )

    expect(screen.getByRole('status')).toHaveTextContent('Cargando indicador…')

    act(() => vi.advanceTimersByTime(320))

    expect(screen.getByText('Animales')).toBeInTheDocument()
  })

  it('prioritizes the mount skeleton over an already rendered table', () => {
    vi.useFakeTimers()
    render(
      <InitialSkeletonProvider>
        <DataTable>
          <tbody>
            <tr>
              <td>Dato disponible</td>
            </tr>
          </tbody>
        </DataTable>
      </InitialSkeletonProvider>,
    )

    expect(screen.getByRole('status')).toHaveTextContent('Cargando…')
    expect(screen.queryByText('Dato disponible')).not.toBeInTheDocument()

    act(() => vi.advanceTimersByTime(320))

    expect(screen.getByText('Dato disponible')).toBeInTheDocument()
  })
})
