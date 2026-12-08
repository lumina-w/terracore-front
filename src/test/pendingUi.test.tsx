import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, renderHook, screen, waitFor } from '@testing-library/react'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
vi.mock('dexie-react-hooks', async () => (await import('@/test/liveQuery')).liveQueryModule())
const fetchWithAuth = vi.hoisted(() => vi.fn())
vi.mock('@/services/auth', () => ({ fetchWithAuth, getStoredToken: () => null }))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({ facilityId: null, facilities: [] }),
  useFacilityChoice: () => false,
}))

import { db } from '@/lib/db'
import { RecentActivity } from '@/components/dashboard/RecentActivity'
import { SyncRejectionsList } from '@/components/shared/SyncRejections'
import { OfflineBanner } from '@/components/shared/OfflineBanner'
import { InvitationSent } from '@/features/usuarios/usuarios-page'
import { usePendingActivity } from '@/hooks/usePendingActivity'
import { useDataSynced } from '@/hooks/useDataSynced'
import { announceDataSynced } from '@/lib/pendingActions'
import { resetWarmCache, warmApiCache } from '@/lib/warmCache'
import type { SyncRejection } from '@/lib/db'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb

beforeEach(() => {
  resetFakeDb(fake)
  fetchWithAuth.mockReset()
  fetchWithAuth.mockResolvedValue(
    new Response(
      JSON.stringify({
        count: 1,
        notifications: [
          {
            id: 'n-1',
            type: 'animal_created',
            message: 'Se registró un animal',
            read: true,
            created_at: new Date().toISOString(),
            actor: null,
            metadata: {},
          },
        ],
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      },
    ),
  )
})
afterEach(() => vi.restoreAllMocks())

async function queueAnimal() {
  await fake.outbox.add({
    model: 'animals',
    operation: 'create',
    record_id: 'a-1',
    payload: { name: 'Lola', code: 'BOV-001' },
    created_at: new Date().toISOString(),
  })
}

describe('what was done offline in "Actividad reciente"', () => {
  it('lists the pending records and actions first, each with a Pendiente mark', async () => {
    await queueAnimal()
    await fake.pending_actions.add({
      method: 'POST',
      url: '/api/v1/auth/users/',
      body: '{}',
      label: 'Invitar a Ana',
      module: 'Usuarios',
      created_at: new Date(Date.now() + 1000).toISOString(),
      state: 'pending',
    })

    render(<RecentActivity />)

    await screen.findByText('Se registró un animal')
    const pending = await screen.findAllByTestId('pending-activity')
    expect(pending).toHaveLength(2)
    expect(pending[0]).toHaveTextContent('Invitar a Ana')
    expect(pending[0]).toHaveTextContent('Pendiente')
    expect(pending[0]).toHaveTextContent('Usuarios')
    expect(pending[1]).toHaveTextContent('Creaste un animal (Lola)')
    // the server's entry stays below them
    expect(screen.getByText('Se registró un animal')).toBeInTheDocument()
  })

  it('shows a pending item as it is saved, with no reload', async () => {
    render(<RecentActivity />)
    await screen.findByText('Se registró un animal')
    expect(screen.queryByTestId('pending-activity')).toBeNull()

    await act(async () => {
      await queueAnimal()
    })

    expect(await screen.findByTestId('pending-activity')).toHaveTextContent(
      'Creaste un animal (Lola)',
    )
  })

  it('shows them even before the server has an entry to show', async () => {
    fetchWithAuth.mockResolvedValue(
      new Response(JSON.stringify({ count: 0, notifications: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    await queueAnimal()

    render(<RecentActivity />)

    expect(await screen.findByTestId('pending-activity')).toBeInTheDocument()
  })

  it('usePendingActivity names every synced model and sorts newest first', async () => {
    const at = (n: number) => new Date(2026, 8, 1, 10, n).toISOString()
    const entries: [string, 'create' | 'update' | 'delete', Record<string, unknown>][] = [
      ['crops', 'create', { code: 'CAC-001' }],
      ['facilities', 'update', { name: 'Norte' }],
      ['suppliers', 'delete', { name: 'Agro' }],
      ['purchases', 'create', { invoice_number: 'F-1' }],
      ['losses', 'create', { description: 'Robo' }],
    ]
    for (const [i, [model, operation, payload]] of entries.entries()) {
      await fake.outbox.add({ model, operation, record_id: `r${i}`, payload, created_at: at(i) })
    }

    const { result } = renderHook(() => usePendingActivity())

    await waitFor(() => expect(result.current).toHaveLength(5))
    expect(result.current.map((p) => p.text)).toEqual([
      'Creaste una pérdida (Robo)',
      'Creaste una compra (F-1)',
      'Eliminaste un proveedor (Agro)',
      'Editaste una sede (Norte)',
      'Creaste un cultivo (CAC-001)',
    ])
    expect(result.current[0].module).toBe('Finanzas')
  })
})

describe('the tray of refusals', () => {
  const base: SyncRejection = {
    id: 'x',
    model: 'crops',
    record_id: 'c-1',
    operation: 'create',
    label: 'CCN-51 (CAC-001)',
    message: 'Ya existe un cultivo.',
    rejected_at: '2026-09-25T10:00:00Z',
  }

  it('names the new modules and shows a refused action under its module', () => {
    render(
      <SyncRejectionsList
        onDismiss={() => {}}
        rejections={[
          base,
          {
            ...base,
            id: 'a',
            model: 'facilities',
            label: 'Sede 2',
            message: 'Alcanzaste el límite. Mejorar a Profesional para tener más sedes.',
          },
          { ...base, id: 'b', model: 'purchases', label: 'F-1' },
          { ...base, id: 'c', model: 'losses', label: 'Robo' },
          { ...base, id: 'd', model: 'suppliers', label: 'Agro' },
          {
            ...base,
            id: 'e',
            model: 'action',
            module: 'Usuarios',
            operation: null,
            label: 'Invitar a Ana',
            message: 'Ya existe un usuario con ese correo.',
          },
        ]}
      />,
    )

    for (const text of ['Cultivos', 'Sedes', 'Compras', 'Pérdidas', 'Proveedores', 'Usuarios']) {
      expect(screen.getAllByText(new RegExp(text)).length).toBeGreaterThan(0)
    }
    expect(screen.getByText(/Mejorar a Profesional/)).toBeInTheDocument()
    expect(screen.getByText('Invitar a Ana')).toBeInTheDocument()
    expect(screen.getByText('Ya existe un usuario con ese correo.')).toBeInTheDocument()
  })
})

describe('the offline notice', () => {
  it('says every module keeps working, finance figures are approximate and what needs internet', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    render(<OfflineBanner />)

    const text = screen.getByRole('status').textContent ?? ''
    expect(text).toContain('todos los módulos siguen guardando')
    expect(text).toContain('las cifras de Finanzas son aproximadas')
    expect(text).toContain('cambiar la contraseña o pagar con tarjeta necesitan internet')
  })
})

describe('an invitation saved offline', () => {
  it('says it was saved and that the email goes out later, not that it was sent', () => {
    render(
      <InvitationSent
        email="ana@finca.co"
        invitationSent
        queued
        detail="Guardamos la invitación. Enviaremos el correo a ana@finca.co cuando vuelva la conexión."
        onClose={() => {}}
      />,
    )

    expect(screen.getByText('Invitación guardada para ana@finca.co')).toBeInTheDocument()
    expect(
      screen.getByText(/Enviaremos el correo a ana@finca.co cuando vuelva la conexión/),
    ).toBeInTheDocument()
    expect(screen.queryByText(/vence en 7 días/)).toBeNull()
    expect(screen.queryByText(/Invitación enviada/)).toBeNull()
  })
})

describe('refreshing the screens when the server accepted queued work', () => {
  it('useDataSynced calls back on the event, and stops after unmount', () => {
    const refetch = vi.fn()
    const { unmount } = renderHook(() => useDataSynced(refetch))

    announceDataSynced()
    expect(refetch).toHaveBeenCalledTimes(1)

    unmount()
    announceDataSynced()
    expect(refetch).toHaveBeenCalledTimes(1)
  })
})

describe('warming the saved answers', () => {
  it('asks for each REST screen once, and not again for half an hour', async () => {
    resetWarmCache()
    const get = vi.fn(async (_url: string) => new Response('{}'))
    const pages = vi.fn(async (_url: string) => [])

    await warmApiCache(get, pages as never, 1_000)
    const asked = get.mock.calls.length + pages.mock.calls.length
    expect(asked).toBeGreaterThan(5)
    expect(get.mock.calls.map((c) => c[0])).toContain('/api/v1/billing/status/')
    expect(pages.mock.calls.map((c) => c[0])).toContain('/api/v1/auth/users/')

    await warmApiCache(get, pages as never, 1_000 + 60_000)
    expect(get.mock.calls.length + pages.mock.calls.length).toBe(asked)

    await warmApiCache(get, pages as never, 1_000 + 31 * 60_000)
    expect(get.mock.calls.length + pages.mock.calls.length).toBe(asked * 2)
  })

  it('asks for the payment history only when the user is an administrator', async () => {
    // The backend answers 403 on `billing/payments/` to any other role.
    const PAYMENTS = '/api/v1/billing/payments/?page=1'
    const get = vi.fn(async (_url: string) => new Response('{}'))
    const pages = vi.fn(async (_url: string) => [])
    const asked = () => get.mock.calls.map((c) => c[0])

    resetWarmCache()
    await warmApiCache(get, pages as never, 1)
    expect(asked()).not.toContain(PAYMENTS)

    resetWarmCache()
    await warmApiCache(get, pages as never, 1, { isAdmin: false })
    expect(asked()).not.toContain(PAYMENTS)

    resetWarmCache()
    await warmApiCache(get, pages as never, 1, { isAdmin: true })
    expect(asked()).toContain(PAYMENTS)
  })

  it('never fails because an endpoint is closed to the role', async () => {
    resetWarmCache()
    const get = vi.fn(async (_url: string): Promise<Response> => {
      throw new Error('403')
    })
    const pages = vi.fn(async (_url: string) => {
      throw new Error('403')
    })
    await expect(warmApiCache(get, pages as never, 5)).resolves.toBeUndefined()
  })
})
