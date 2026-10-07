import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('@/lib/db', async () => (await import('./fakeDexie')).fakeDbModule())
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  fetchAllPages: vi.fn().mockResolvedValue([]),
}))

import { COL_MIN_W } from '@/lib/tableWidths'
import { SyncRejectionsList } from '@/components/shared/SyncRejections'
import { PaymentRow } from '@/features/billing/billing-page'
import { MovimientosMobileCards, MovimientosTable } from '@/components/Insumos/MovimientosTable'
import type { GlobalMovement } from '@/features/insumos/insumosService'
import type { SyncRejection } from '@/lib/db'
import type { Insumo } from '@/features/insumos/types'
import { SuppliesSummaryCards } from '@/components/supplies/SuppliesSummaryCards'
import { SupplyDetailModal } from '@/components/supplies/SupplyDetailModal'

// Row lists that sit side by side with a button or a badge keep a minimum width
// for their text, and every quantity shown has up to 3 decimals without
// trailing zeros (es-CO).

describe('minimum widths of the row lists', () => {
  it('the rejected-changes tray gives its text a minimum width and wraps the button', () => {
    const r: SyncRejection = {
      id: 'supplies:s1',
      model: 'supplies',
      record_id: 's1',
      operation: 'update',
      label: 'Urea (IN-1)',
      message: 'Stock insuficiente.',
      rejected_at: '2026-09-29T15:30:00.000Z',
    }
    render(<SyncRejectionsList rejections={[r]} onDismiss={() => {}} />)
    const text = screen.getByText('Urea (IN-1)').parentElement as HTMLElement
    expect(text).toHaveClass(COL_MIN_W.name)
    expect(text.parentElement).toHaveClass('flex-wrap')
  })

  it('a payment row keeps its amount and date from being squeezed by the badge', () => {
    render(
      <PaymentRow
        payment={
          {
            id: 'p',
            amount_cop: '120000',
            status: 'approved',
            created_at: '2026-09-01T10:00:00Z',
          } as never
        }
      />,
    )
    const text = screen.getByText(/120/).closest('div')?.parentElement as HTMLElement
    expect(text).toHaveClass(COL_MIN_W.short)
  })
})

const MOVEMENT: GlobalMovement = {
  id: 'm1',
  tipo: 'entrada',
  cantidad: 1.25,
  cantidadAnterior: 0.5,
  cantidadNueva: 1.75,
  nota: '',
  userId: null,
  userEmail: null,
  userName: null,
  userFullName: null,
  unitCost: null,
  createdAt: '2026-09-01T10:00:00Z',
  supplyName: 'Sal',
  supplyCode: 'INS-001',
  supplyUuid: 's1',
  supplyQty: 1.75,
  supplyUnit: 'kg',
}

const PROPS = {
  paginated: [MOVEMENT],
  filteredCount: 1,
  isAdmin: false,
  currentUserId: null,
  currentUserName: null,
  currentUserEmail: null,
  deletingId: null,
  fmtDateTime: (s: string) => s,
  onInvert: () => {},
  onDelete: () => {},
}

describe('quantities in the movements', () => {
  it('the table shows up to 3 decimals, es-CO, no trailing zeros', () => {
    render(
      <table>
        <MovimientosTable {...PROPS} />
      </table>,
    )
    expect(screen.getByText('1,25')).toBeInTheDocument()
    expect(screen.getByText('0,5')).toBeInTheDocument()
    expect(screen.getByText('1,75')).toBeInTheDocument()
  })

  it('the cards do too', () => {
    render(<MovimientosMobileCards {...PROPS} />)
    expect(screen.getByText('+1,25')).toBeInTheDocument()
    expect(screen.getByText(/0,5 → 1,75/)).toBeInTheDocument()
  })
})

describe('quantities in the supply summary and detail', () => {
  const insumo = {
    _uuid: 's1',
    id: 'INS-001',
    nombre: 'Sal',
    categoria: 'Alimento',
    cantidad: 0.125,
    minimo: 1.25,
    unidad: 'kg',
    proveedor: 'Solla',
    ultimaCompra: '2026-01-01',
    unit_cost: 20,
  } as unknown as Insumo

  it('the critical stock pill shows 0,125 kg', async () => {
    const user = userEvent.setup()
    render(<SuppliesSummaryCards insumos={[insumo]} loading={false} />)
    await user.click(screen.getByText('Ver resumen'))
    expect(screen.getAllByText(/0,125/).length).toBeGreaterThan(0)
  })

  it('the detail modal shows the stock without float noise', async () => {
    render(
      <SupplyDetailModal supply={{ ...insumo, cantidad: 0.1 + 0.2 }} isOpen onClose={() => {}} />,
    )
    expect((await screen.findAllByText(/0,3/)).length).toBeGreaterThan(0)
    expect(screen.queryByText(/0\.30000000000000004/)).toBeNull()
  })
})
