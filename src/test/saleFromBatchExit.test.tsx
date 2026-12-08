import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

const navigate = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => navigate,
}))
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
vi.mock('@/lib/dates', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dates')>()),
  todayInBogota: () => '2026-11-16',
}))
vi.mock('@/features/finance/format', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/finance/format')>()),
  todayISO: () => '2026-11-16',
}))

import { db } from '@/lib/db'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'
import { BatchExitModal } from '@/features/produccion/BatchStockModals'
import { SalesTab } from '@/features/finance/SalesTab'
import type { LoteProd } from '@/features/produccion/types'

const fake = db as unknown as FakeDb

const batch: LoteProd = {
  _uuid: 'b1',
  id: 'LCH-001',
  rama: 'pecuaria',
  fecha: '2026-11-03',
  nombre: 'Ordeño mañana',
  producto: 'Leche',
  productoNombre: 'Leche entera',
  ubicacion: '',
  facility: 'f1',
  cantidad: 200,
  unidad: 'L',
  suppliesUsed: [],
  responsable: 'u1',
  horas: null,
  costo: 0,
  notas: '',
  sale_price: null,
}

beforeEach(() => {
  navigate.mockReset()
  resetFakeDb(fake)
})

describe('Registrar salida > Venta', () => {
  it('asks for the quantity and date and carries them to Finanzas', () => {
    render(<BatchExitModal batch={batch} available={120} onCancel={() => {}} onSave={vi.fn()} />)
    const go = screen.getByRole('button', { name: /continuar en finanzas/i })
    expect(go).toBeDisabled()

    fireEvent.change(screen.getByLabelText(/cantidad/i), { target: { value: '150' } })
    expect(screen.getByText('Solo quedan 120 L.')).toBeInTheDocument()
    expect(go).toBeDisabled()

    fireEvent.change(screen.getByLabelText(/cantidad/i), { target: { value: '30' } })
    expect(go).toBeEnabled()
    fireEvent.click(go)
    const url = new URL(navigate.mock.calls[0][0], 'http://x')
    expect(url.pathname).toBe('/finanzas')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      tab: 'ventas',
      lote: 'b1',
      cantidad: '30',
      fecha: '2026-11-16',
    })
  })

  it('opens the new sale with the batch, quantity and date filled in', async () => {
    await fake.production_batches.add({
      id: 'b1',
      batch_code: 'LCH-001',
      product: 'Leche',
      unit: 'L',
      quantity: '200',
      facility: 'f1',
      deleted_at: null,
      voided_at: null,
    })
    let creating = false
    const { rerender } = render(
      <SalesTab
        creating={creating}
        onCreatingChange={(v) => (creating = v)}
        newSaleBatch="b1"
        newSaleQuantity="30"
        newSaleDate="2026-11-10"
      />,
    )
    await vi.waitFor(() => expect(creating).toBe(true))
    rerender(
      <SalesTab
        creating={creating}
        onCreatingChange={(v) => (creating = v)}
        newSaleBatch="b1"
        newSaleQuantity="30"
        newSaleDate="2026-11-10"
      />,
    )
    expect(await screen.findByLabelText(/^producto/i)).toHaveValue('Leche')
    expect(screen.getByLabelText(/^cantidad/i)).toHaveValue('30')
    expect(document.getElementById('sale-date')).toHaveValue('2026-11-10')
  })
})
