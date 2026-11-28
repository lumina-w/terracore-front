import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

// Movimientos of Insumos has the dropdown of its chip column, like Inventario has Stock.

vi.mock('@/components/layout/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/components/shared/ScopeBadge', () => ({ ScopeBadge: () => null }))
vi.mock('@/hooks/useModuleAccess', () => ({
  useModuleAccess: () => ({ csvImport: true, csvExport: true }),
}))
vi.mock('@/hooks/useTrialGuard', () => ({
  useTrialGuard: () => ({
    isBlocked: false,
    isReadOnly: false,
    isExportBlocked: false,
    needsCard: false,
    status: null,
  }),
}))
vi.mock('@/hooks/useRole', () => ({
  useRole: () => ({
    role: 'admin',
    currentUserName: 'ana',
    currentUserId: '1',
    isAdmin: true,
    canWrite: true,
    canDelete: true,
    canExport: true,
    canImport: true,
  }),
}))
vi.mock('@/hooks/useInsumos', () => ({
  useInsumos: () => ({
    insumos: [],
    loading: false,
    error: null,
    refetch: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    bulkDelete: vi.fn(),
    patchNote: vi.fn(),
    adjust: vi.fn(),
  }),
}))
vi.mock('@/features/insumos/insumosService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/insumos/insumosService')>()),
  getAllStockMovements: vi.fn(),
}))

import { getAllStockMovements, type GlobalMovement } from '@/features/insumos/insumosService'
import { InsumosPage } from '@/features/insumos/insumos-page'

function movement(id: string, tipo: 'entrada' | 'salida', supplyName: string): GlobalMovement {
  return {
    id,
    tipo,
    cantidad: 5,
    cantidadAnterior: 10,
    cantidadNueva: tipo === 'entrada' ? 15 : 5,
    nota: '',
    reason: 'ajuste_manual',
    userId: null,
    userEmail: null,
    userName: null,
    userFullName: null,
    unitCost: null,
    createdAt: '2026-11-01T10:00:00Z',
    supplyName,
    supplyCode: id,
    supplyUuid: id,
    supplyQty: 10,
    supplyUnit: 'kg',
  }
}

beforeEach(() => {
  vi.mocked(getAllStockMovements).mockResolvedValue([
    movement('m1', 'entrada', 'Concentrado'),
    movement('m2', 'salida', 'Sal mineralizada'),
  ])
})

describe('Insumos Movimientos dropdown', () => {
  it('is named Tipo de movimiento, opens on Todos and filters the movements', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <InsumosPage />
      </MemoryRouter>,
    )
    expect(screen.queryByRole('button', { name: 'Tipo de movimiento' })).toBeNull()
    await user.click(screen.getByRole('tab', { name: /Movimientos/ }))
    await screen.findAllByText('Sal mineralizada')

    await user.click(screen.getByRole('button', { name: 'Tipo de movimiento' }))
    const list = within(screen.getByRole('listbox', { name: 'Tipo de movimiento' }))
    expect(
      list.getAllByRole('button').map((o) => o.textContent?.replace(/\d+$/, '').trim()),
    ).toEqual(['Todos', 'Entrada', 'Salida'])
    await user.click(list.getByRole('button', { name: /^Entrada/ }))
    expect(screen.queryAllByText('Sal mineralizada')).toHaveLength(0)
    expect(screen.getAllByText('Concentrado').length).toBeGreaterThan(0)
  })
})

describe('Insumos Movimientos is a history', () => {
  it('shows no action to invert or delete a movement', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <InsumosPage />
      </MemoryRouter>,
    )
    await user.click(screen.getByRole('tab', { name: /Movimientos/ }))
    await screen.findAllByText('Concentrado')
    expect(screen.queryByRole('button', { name: /Eliminar movimiento/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Invertir/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: /Acciones/ })).not.toBeInTheDocument()
  })
})
