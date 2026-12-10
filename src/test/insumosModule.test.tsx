import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
vi.mock('@/features/insumos/insumosService', async (orig) => ({
  ...(await orig<typeof import('@/features/insumos/insumosService')>()),
  getStockMovements: vi.fn().mockResolvedValue([]),
}))

import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { nextInsumoCode } from '@/features/insumos/importSpecs'
import { ImportAnimation } from '@/components/shared/ImportAnimation'
import { finishImportAnimation } from '@/lib/importAnimation'
import { SupplyDetailModal } from '@/components/supplies/SupplyDetailModal'
import { SuppliesSummaryCards } from '@/components/supplies/SuppliesSummaryCards'
import { DataTable, NameCell } from '@/components/shared/DataTable'
import { SupplyTypeIcon } from '@/components/ui/supply-type-icon'
import { DeleteConfirmModal } from '@/components/molecules/delete-confirm-modal'
import type { Insumo } from '@/features/insumos/types'
import { CropDetailModal } from '@/components/crops/CropDetailModal'
import type { Crop } from '@/features/cultivos/types'

const SUPPLY: Insumo = {
  _uuid: 'u-1',
  id: 'VAC-001',
  nombre: 'Aftosa',
  categoria: 'Vacuna',
  cantidad: 10,
  minimo: 2,
  unidad: 'unidad',
  proveedor: 'Vecol',
  ultimaCompra: '2026-01-10',
  unit_cost: 5000,
  nota: 'Refrigerar',
  facility: null,
}

describe('supply ID by type', () => {
  it('uses the first three letters of the type and the next free number', () => {
    expect(nextInsumoCode('Vacuna', [])).toBe('VAC-001')
    expect(nextInsumoCode('Vacuna', ['VAC-001', 'VAC-007', 'MED-020', 'INS-030'])).toBe('VAC-008')
    expect(nextInsumoCode('Medicamento', ['VAC-009'])).toBe('MED-001')
    expect(nextInsumoCode('Otro', ['OTR-099'])).toBe('OTR-100')
  })
})

/** Runs the feed's timers tick by tick, letting React commit each step. */
async function advance(ticks = 40) {
  for (let i = 0; i < ticks; i++) await act(async () => vi.advanceTimersByTime(30))
}

describe('ImportAnimation', () => {
  it('adds the rows one by one and holds the last until the import is done', async () => {
    vi.useFakeTimers()
    try {
      render(
        <ImportAnimation labels={['A-001 · Uno', 'A-002 · Dos', 'A-003 · Tres']} realDone={null} />,
      )
      expect(screen.getByText('0 de 3 filas agregadas')).toBeInTheDocument()
      await advance()
      // Online the server answers the whole file at once: the feed waits on the last row.
      expect(screen.getByText('2 de 3 filas agregadas')).toBeInTheDocument()
      let done = false
      void finishImportAnimation().then(() => (done = true))
      await advance()
      expect(screen.getByText('3 de 3 filas agregadas')).toBeInTheDocument()
      expect(screen.getByText('A-003 · Tres')).toBeInTheDocument()
      expect(done).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not run past the rows really saved offline', async () => {
    vi.useFakeTimers()
    try {
      render(<ImportAnimation labels={['a', 'b', 'c', 'd']} realDone={1} />)
      await advance()
      expect(screen.getByText('1 de 4 filas agregadas')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('resolves at once when no import is animating', async () => {
    await expect(finishImportAnimation()).resolves.toBeUndefined()
  })
})

describe('SupplyDetailModal', () => {
  it('keeps the supply facts and makes Ajustar stock the primary action', async () => {
    const onAdjust = vi.fn()
    render(
      <SupplyDetailModal
        supply={SUPPLY}
        isOpen
        onClose={vi.fn()}
        onAdjust={onAdjust}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Aftosa')).toBeInTheDocument()
    expect(within(dialog).getByText('VAC-001 · Vacuna')).toBeInTheDocument()
    expect(within(dialog).getByText('Vecol')).toBeInTheDocument()
    expect(within(dialog).getByText('Refrigerar')).toBeInTheDocument()
    expect(within(dialog).getByText('Valor total')).toBeInTheDocument()
    const labels = within(dialog)
      .getAllByRole('button')
      .map((b) => b.textContent?.trim())
    expect(labels).toEqual(['Cerrar', 'Editar', 'Eliminar', 'Ajustar stock'])
    await userEvent.click(within(dialog).getByRole('button', { name: 'Ajustar stock' }))
    expect(onAdjust).toHaveBeenCalledWith(SUPPLY)
    expect(await screen.findByText('Sin movimientos registrados.')).toBeInTheDocument()
  })
})

describe('SuppliesSummaryCards', () => {
  it('breaks the inventory value down by type, closed by default', async () => {
    render(
      <SuppliesSummaryCards
        insumos={[
          SUPPLY,
          {
            ...SUPPLY,
            _uuid: 'u-2',
            id: 'MED-001',
            nombre: 'Ivermectina',
            categoria: 'Medicamento',
            unit_cost: 100,
          },
        ]}
        loading={false}
      />,
    )
    const value = screen.getByRole('img', { name: 'Valor por tipo' })
    expect(value.children).toHaveLength(2)
    expect(screen.getAllByText('Medicamento').length).toBeGreaterThan(0)
    // Closed by default, like every collapsible card.
    await userEvent.click(screen.getByText('Ver resumen'))
    await userEvent.click(screen.getByText('Colapsar resumen'))
    expect(screen.getByText('Ver resumen')).toBeInTheDocument()
  })
})

describe('shared table', () => {
  it('shows the type chip next to the name and opens the detail', async () => {
    const onOpen = vi.fn()
    render(
      <DataTable>
        <tbody>
          <tr>
            <NameCell icon={<SupplyTypeIcon tipo="Vacuna" />} name="Aftosa" onOpen={onOpen} />
          </tr>
        </tbody>
      </DataTable>,
    )
    expect(screen.getByRole('img', { name: 'Vacuna' })).toBeInTheDocument()
    await userEvent.click(screen.getByText('Aftosa'))
    expect(onOpen).toHaveBeenCalled()
  })
})

describe('DeleteConfirmModal', () => {
  it('shows the question, the blue guidance and confirms or cancels', async () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    render(
      <DeleteConfirmModal
        title="Eliminar insumo"
        question="¿Seguro que quieres eliminar Aftosa?"
        guidance="Úsalo solo si lo cargaste por error."
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    )
    expect(screen.getByText('Eliminar insumo')).toBeInTheDocument()
    expect(screen.getByText('Esta acción no se puede deshacer.')).toBeInTheDocument()
    expect(screen.getByText('Úsalo solo si lo cargaste por error.')).toBeInTheDocument()
    await userEvent.click(screen.getByText('Eliminar'))
    expect(onConfirm).toHaveBeenCalled()
    await userEvent.click(screen.getByText('Cancelar'))
    expect(onCancel).toHaveBeenCalled()
  })
})

describe('CropDetailModal footer', () => {
  const crop: Crop = {
    id: 'c1',
    code: 'FRU-001',
    type: 'frutales',
    name: 'Plátano',
    variety: 'Hartón',
    area_hectares: '2.50',
    planting_date: '2026-01-15',
    planting_cost: '0',
    maintenance_cost: '0',
    status: 'activo',
    close_reason: null,
    closed_at: null,
    loss_cause: '',
    close_note: '',
    partial_losses: [],
    location: 'Lote 3',
    facility: null,
    note: '',
  }
  const labels = () => screen.getAllByRole('button').map((b) => b.textContent?.trim())
  const props = {
    onClose: vi.fn(),
    onEdit: vi.fn(),
    onDelete: vi.fn(),
    onCloseCycle: vi.fn(),
    onReopenCycle: vi.fn(),
  }

  it('orders an open cycle Cerrar, Editar, Eliminar and Cerrar ciclo as the primary action', () => {
    render(<CropDetailModal crop={crop} {...props} />)
    expect(labels()).toEqual(['Cerrar', 'Editar', 'Eliminar', 'Cerrar ciclo'])
    fireEvent.click(screen.getByText('Cerrar ciclo'))
    expect(props.onCloseCycle).toHaveBeenCalled()
  })

  it('offers Reabrir ciclo instead of Cerrar ciclo once the cycle is closed', () => {
    render(
      <CropDetailModal
        crop={{
          ...crop,
          status: 'cosechado',
          close_reason: 'cosecha_final',
          closed_at: '2026-05-01',
        }}
        {...props}
      />,
    )
    expect(labels()).toEqual(['Cerrar', 'Editar', 'Eliminar', 'Reabrir ciclo'])
  })

  it('offers Registrar pérdida parcial while the cycle is open, under Más acciones', async () => {
    const onPartialLoss = vi.fn()
    render(<CropDetailModal crop={crop} {...props} onPartialLoss={onPartialLoss} />)
    await userEvent.click(screen.getByText('Más acciones'))
    await userEvent.click(screen.getByRole('menuitem', { name: /Registrar pérdida parcial/ }))
    expect(onPartialLoss).toHaveBeenCalledWith(crop)
  })

  it('hides Registrar pérdida parcial once the cycle is closed', () => {
    render(
      <CropDetailModal
        crop={{
          ...crop,
          status: 'cosechado',
          close_reason: 'cosecha_final',
          closed_at: '2026-05-01',
        }}
        {...props}
        onPartialLoss={vi.fn()}
      />,
    )
    expect(labels()).toEqual(['Cerrar', 'Editar', 'Eliminar', 'Reabrir ciclo'])
  })
})
