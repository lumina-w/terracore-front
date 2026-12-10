import { describe, expect, it, vi } from 'vitest'

vi.mock('dexie-react-hooks', () => ({ useLiveQuery: () => [] }))
vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({
    facilityId: 'f1',
    activeFacility: { id: 'f1', name: 'Norte' },
    facilities: [
      { id: 'f1', name: 'Norte', is_active: true },
      { id: 'f2', name: 'Sur', is_active: true },
    ],
  }),
}))

import { fireEvent, render, screen } from '@testing-library/react'
import { InsumoForm } from '@/features/insumos/insumos-page'
import type { Insumo } from '@/features/insumos/types'

const supply = (over: Partial<Insumo>): Insumo => ({
  _uuid: 'u1',
  id: 'ALI-001',
  nombre: 'Melaza',
  categoria: 'Alimento',
  cantidad: 10,
  minimo: 1,
  unidad: 'kg',
  proveedor: '',
  ubicacion: 'Bodega',
  ultimaCompra: '',
  unit_cost: 0,
  nota: null,
  ...over,
})

const renderForm = (props: Partial<Parameters<typeof InsumoForm>[0]> = {}) =>
  render(
    <InsumoForm title="Nuevo insumo" sub="" onCancel={() => {}} onSave={() => {}} {...props} />,
  )

describe('InsumoForm', () => {
  it('refuses a name repeated in the same facility, not in another one', () => {
    renderForm({ existingInsumos: [supply({ facility: 'f2' })] })
    fireEvent.change(screen.getByPlaceholderText('Ej. Concentrado 18%'), {
      target: { value: 'melaza' },
    })
    expect(screen.queryByText('Ya existe un insumo con ese nombre en esta sede.')).toBeNull()
  })

  it('flags the same name in its own facility', () => {
    renderForm({ existingInsumos: [supply({ facility: 'f1' })] })
    fireEvent.change(screen.getByPlaceholderText('Ej. Concentrado 18%'), {
      target: { value: 'Melaza ' },
    })
    expect(screen.getByText('Ya existe un insumo con ese nombre en esta sede.')).toBeInTheDocument()
  })

  it('asks for a registered supplier when the plan has the catalog', () => {
    renderForm({ supplierCatalog: true, supplierOptions: ['Solla'] })
    fireEvent.change(screen.getByPlaceholderText('Elige un proveedor'), {
      target: { value: 'Otro' },
    })
    expect(screen.getByText('Elige un proveedor registrado en Finanzas.')).toBeInTheDocument()
  })

  it('shows the content per unit fields', () => {
    renderForm()
    expect(screen.getByText('Contenido por unidad')).toBeInTheDocument()
    expect(screen.getByText('Unidad del contenido')).toBeInTheDocument()
  })
})
