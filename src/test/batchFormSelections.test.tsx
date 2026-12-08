import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
vi.mock('dexie-react-hooks', async () => (await import('@/test/liveQuery')).liveQueryModule())
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(async () => new Response('[]', { status: 200 })),
  getStoredToken: () => null,
}))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({
    facilityId: null,
    facilities: [{ id: 'f1', name: 'Finca Norte', is_active: true }],
  }),
  useFacilityChoice: () => false,
}))

import { db } from '@/lib/db'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'
import { BatchForm } from '@/features/produccion/BatchForm'
import type { LoteProd } from '@/features/produccion/types'
import type { Insumo } from '@/features/insumos/types'

const fake = db as unknown as FakeDb

const milk: LoteProd = {
  _uuid: 'b1',
  id: 'LCH-001',
  rama: 'pecuaria',
  tipo: 'leche',
  fecha: '2026-11-03',
  nombre: 'Ordeño mañana',
  producto: 'Leche',
  productoNombre: 'Leche entera',
  ubicacion: 'Establo',
  facility: 'f1',
  animales: ['a1'],
  cantidad: 200,
  unidad: 'L',
  suppliesUsed: [{ name: 'Sal mineral', quantity: 2, unit: 'kg', supply_id: 's1' }],
  responsable: 'u1',
  horas: 2,
  costo: 0,
  notas: '',
  sale_price: 2000,
}

const insumos = [
  {
    _uuid: 's1',
    nombre: 'Sal mineral',
    cantidad: 10,
    unidad: 'kg',
    unit_cost: 1500,
    facility: 'f1',
  },
] as unknown as Insumo[]

const renderForm = (initial: LoteProd) =>
  render(
    <BatchForm
      initial={initial}
      title="Editar lote"
      subtitle=""
      teamUsers={[]}
      insumos={insumos}
      crops={[]}
      facilities={[{ id: 'f1', name: 'Finca Norte' }] as never}
      defaultFacility="f1"
      isAdmin={false}
      currentUserId="u1"
      onCancel={() => {}}
      onSave={vi.fn()}
    />,
  )

const gridCell = (el: HTMLElement) => el.closest('.grid > div') as HTMLElement

beforeEach(async () => {
  resetFakeDb(fake)
  await fake.animals.add({
    id: 'a1',
    code: 'BOV-001',
    name: 'Lola',
    type: 'bovino',
    sex: 'hembra',
    location: 'Establo',
    facility: 'f1',
    deleted_at: null,
  })
})

describe('BatchForm selections', () => {
  it('lists the picked animals and supplies on their own wide rows', async () => {
    renderForm(milk)
    const animals = await screen.findByRole('region', { name: 'Animales seleccionados' })
    expect(within(animals).getByText('BOV-001 · Lola')).toBeInTheDocument()
    expect(gridCell(animals)).toHaveClass('md:col-span-2')
    expect(screen.getByText('1 animal seleccionado')).toBeInTheDocument()

    const supplies = screen.getByRole('region', { name: 'Insumos seleccionados' })
    expect(within(supplies).getByText('Sal mineral')).toBeInTheDocument()
    expect(gridCell(supplies)).toHaveClass('md:col-span-2')
    expect(gridCell(screen.getByText('Resumen de costos'))).toHaveClass('md:col-span-2')
    const price = gridCell(document.getElementById('lote-precio')!)
    const hours = gridCell(document.getElementById('lote-horas')!)
    expect(price.nextElementSibling).toBe(hours)
    expect(price).not.toHaveClass('md:col-span-2')
    expect(hours).not.toHaveClass('md:col-span-2')

    fireEvent.click(within(animals).getByRole('button', { name: 'Quitar BOV-001 · Lola' }))
    expect(screen.queryByRole('region', { name: 'Animales seleccionados' })).toBeNull()
  })

  it('shows nothing about crops on a livestock batch', async () => {
    renderForm(milk)
    await screen.findByRole('region', { name: 'Animales seleccionados' })
    expect(screen.queryByText('Ciclo de cultivo')).toBeNull()
    expect(screen.queryByText('Área sembrada del ciclo')).toBeNull()
    expect(screen.queryByText('Área cosechada (ha)')).toBeNull()
  })

  it('shows nothing about animals on a crop batch', () => {
    renderForm({
      ...milk,
      rama: 'agricola',
      tipo: 'hortalizas' as LoteProd['tipo'],
      animales: [],
      crop: null,
    })
    expect(screen.getByText('Ciclo de cultivo')).toBeInTheDocument()
    expect(screen.queryByText('Animales que aportaron')).toBeNull()
  })

  it('hides the animals of a type that does not need them', () => {
    renderForm({ ...milk, tipo: 'apicolas', animales: [] })
    expect(screen.queryByText('Animales que aportaron')).toBeNull()
    expect(screen.queryByText('Ciclo de cultivo')).toBeNull()
  })
})
