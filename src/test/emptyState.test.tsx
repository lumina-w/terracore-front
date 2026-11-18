import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { EmptyState } from '@/components/molecules/empty-state'

describe('EmptyState', () => {
  it('shows the module title and its hint when there are no records', () => {
    render(
      <EmptyState
        icon="rabbit"
        title="Sin animales registrados"
        description="Agrega tu primer animal o impórtalos desde una plantilla."
      />,
    )
    expect(screen.getByText('Sin animales registrados')).toBeInTheDocument()
    expect(
      screen.getByText('Agrega tu primer animal o impórtalos desde una plantilla.'),
    ).toBeInTheDocument()
  })

  it('switches to "Sin resultados" when the filters hide every record', () => {
    render(<EmptyState icon="rabbit" title="Sin animales registrados" filtered />)
    expect(screen.getByText('Sin resultados')).toBeInTheDocument()
    expect(screen.queryByText('Sin animales registrados')).toBeNull()
    expect(screen.getByText('No hay registros que coincidan con los filtros.')).toBeInTheDocument()
  })

  it('keeps the filter summary given by the module', () => {
    render(<EmptyState title="Sin cultivos registrados" description="Tipo: Fruta" filtered />)
    expect(screen.getByText('Tipo: Fruta')).toBeInTheDocument()
  })
})
