import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('@/hooks/useRole', () => ({
  useRole: () => ({ role: 'admin', isAdmin: true, canWrite: true, canDelete: true }),
}))
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn().mockResolvedValue({ ok: false }),
}))
vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
}))

import { NotificationDetailModal } from '@/components/NotificationDetailModal'
import type { AppNotification } from '@/hooks/useNotifications'

function makeNotif(overrides: Partial<AppNotification>): AppNotification {
  return {
    id: 'n1',
    type: 'animal_created',
    message: 'mensaje',
    read: true,
    created_at: '2026-01-01T00:00:00Z',
    actor: 'Ana',
    metadata: {},
    ...overrides,
  }
}

function open(n: AppNotification) {
  render(<NotificationDetailModal notification={n} onClose={() => {}} />)
}

describe('NotificationDetailModal: grouped entries', () => {
  const grouped = makeNotif({
    type: 'animal_created',
    message: 'Ana creó 4 animales: A-1, A-2, A-3, A-4',
    metadata: {
      model: 'animal',
      agrupado: true,
      cantidad: 4,
      items: ['A-1', 'A-2', 'A-3', 'A-4'],
    },
  })

  it('shows N registros and the labels without needing nombre or codigo', async () => {
    open(grouped)
    expect(await screen.findByText('4 registros')).toBeInTheDocument()
    expect(screen.getByText('Registros incluidos')).toBeInTheDocument()
    for (const label of ['A-1', 'A-2', 'A-3', 'A-4']) {
      expect(screen.getByText(label)).toBeInTheDocument()
    }
  })

  it('does not print the count as a quantity, nor the flags, in the detail grid', async () => {
    open(grouped)
    await screen.findByText('4 registros')
    expect(screen.queryByText('Cantidad')).toBeNull()
    expect(screen.queryByText('Agrupado')).toBeNull()
    expect(screen.queryByText('Items')).toBeNull()
  })

  it('also reads a grouped supply push, whose cantidad is a count', async () => {
    open(
      makeNotif({
        type: 'supply_updated',
        message: 'Ana actualizó 2 insumos: Sal, Maíz',
        metadata: { model: 'supply', agrupado: true, cantidad: 2, items: ['Sal', 'Maíz'] },
      }),
    )
    expect(await screen.findByText('2 registros')).toBeInTheDocument()
    expect(screen.queryByText('Cantidad')).toBeNull()
  })
})

describe('NotificationDetailModal: import entries', () => {
  const imported = makeNotif({
    type: 'csv_import_request',
    message: 'Ana importó 12 registros en Animales (10 creados, 2 actualizados)',
    metadata: {
      action: 'importacion',
      module: 'animales',
      row_count: 12,
      created: 10,
      updated: 2,
      source: 'server',
    },
  })

  it('shows Importación de N filas en <módulo>', async () => {
    open(imported)
    expect(await screen.findByText('Importación de 12 filas en Animales')).toBeInTheDocument()
  })

  it('lists created and updated, and hides the internal action and source', async () => {
    open(imported)
    await screen.findByText('Importación de 12 filas en Animales')
    expect(screen.getByText('Creados')).toBeInTheDocument()
    expect(screen.getByText('Actualizados')).toBeInTheDocument()
    expect(screen.queryByText('Source')).toBeNull()
    expect(screen.queryByText('Action')).toBeNull()
    expect(screen.queryByText('server')).toBeNull()
  })
})

describe('NotificationDetailModal: new activity types', () => {
  it.each([
    ['crop_created', 'Cultivo registrado'],
    ['facility_access_revoked', 'Acceso a sede retirado'],
    ['user_deleted', 'Usuario eliminado'],
    ['supplier_updated', 'Proveedor actualizado'],
    ['purchase_created', 'Compra registrada'],
    ['loss_deleted', 'Pérdida eliminada'],
    ['company_updated', 'Datos de la empresa actualizados'],
    ['plan_changed', 'Plan cambiado'],
    ['operation_type_changed', 'Tipo de operación cambiado'],
    ['payment_method_updated', 'Método de pago actualizado'],
    ['payment_approved', 'Pago aprobado'],
    ['payment_declined', 'Pago rechazado'],
  ])('titles %s as %s', async (type, title) => {
    open(makeNotif({ type }))
    expect(await screen.findByText(title)).toBeInTheDocument()
  })

  it('shows the fields of a plan change in Spanish', async () => {
    open(
      makeNotif({
        type: 'plan_changed',
        message: 'El plan de la cuenta cambió de semilla a profesional',
        metadata: { model: 'tenant', plan_anterior: 'semilla', plan_nuevo: 'profesional' },
      }),
    )
    expect(await screen.findByText('Plan anterior')).toBeInTheDocument()
    expect(screen.getByText('Plan nuevo')).toBeInTheDocument()
  })
})
