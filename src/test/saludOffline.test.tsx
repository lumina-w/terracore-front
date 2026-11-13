import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'
import { fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

// Salud Animal end to end with the real hooks (useSaludAnimal, useInsumos,
// useSync), the outbox and the sync against a fake backend: registering a
// vaccination without connection, and deleting one online.
//
// Only Date is faked, so every "today" of the page is the same day wherever
// the suite runs, and the timers of the page and of the sync keep running.
vi.hoisted(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-09-15T15:00:00Z'))
})

const net = vi.hoisted(() => ({
  /** What `useOnlineStatus` reports. */
  status: true,
  /** Whether a request reaches the server; without it `fetch` rejects with a TypeError. */
  reachable: true,
}))

// useLiveQuery runs the querier against the fake tables, again when its deps change.
vi.mock('dexie-react-hooks', async () => {
  const React = await import('react')
  return {
    useLiveQuery: (querier: () => unknown, deps: unknown[] = []) => {
      const [value, setValue] = React.useState<unknown>(undefined)
      React.useEffect(() => {
        Promise.resolve(querier()).then(setValue)
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, deps)
      return value
    },
  }
})
vi.mock('@/lib/db', async () => (await import('./fakeDexie')).fakeDbModule())
vi.mock('@/hooks/useOnlineStatus', () => ({ useOnlineStatus: () => net.status }))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({ facilityId: null }),
}))
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  fetchAllPages: vi.fn(),
  fetchLive: vi.fn(),
  getAuthHeader: () => ({}),
  getStoredToken: () => null,
}))
vi.mock('@/components/layout/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/components/shared/ScopeBadge', () => ({ ScopeBadge: () => null }))
vi.mock('@/hooks/useModuleAccess', () => ({
  useModuleAccess: () => ({ csvImport: true, csvExport: true }),
}))
vi.mock('@/hooks/useTrialGuard', () => ({
  useTrialGuard: () => ({ isBlocked: false, isReadOnly: false, needsCard: false, status: null }),
}))
vi.mock('@/hooks/useRole', () => ({
  useRole: () => ({
    role: 'admin',
    currentUserName: 'ana',
    currentUserId: 'vet-1',
    isAdmin: true,
    canWrite: true,
    canDelete: true,
    canExport: true,
    canImport: true,
  }),
}))
vi.mock('@/hooks/useAnimales', () => ({
  useAnimales: () => ({
    animals: [
      {
        _uuid: 'ani-1',
        id: 'BOV-001',
        nombre: 'Lucera',
        tipo: 'Bovino',
        raza: 'Holstein',
        salud: 'Saludable',
      },
    ],
    loading: false,
    load: () => {},
  }),
}))
vi.mock('@/services/csvActivity', () => ({ logCsvActivity: vi.fn() }))
vi.mock('@/services/exportRequest', () => ({
  checkExportApproval: vi.fn(),
  consumeExportApproval: vi.fn(),
  requestExport: vi.fn(),
  approveExport: vi.fn(),
}))

import { fetchWithAuth } from '@/services/auth'
import { db } from '@/lib/db'
import { pullFromServer } from '@/lib/sync'
import { useSync } from '@/hooks/useSync'
import { SaludAnimalPage } from '@/features/salud-animal/salud-animal-page'
import { jsonResponse, resetFakeDb, type FakeDb } from './fakeDexie'
import { FakeSupplyServer } from './fakeSupplyServer'

const fake = db as unknown as FakeDb

type Row = Record<string, unknown>

const VET = { id: 'vet-1', code: 'USR-1', full_name: 'Ana Ruiz', position: 'Veterinario' }

/**
 * The endpoints Salud Animal reaches, following the backend as of #220: the
 * supply rules come from `FakeSupplyServer`; the vaccine create keeps the
 * record, and the vaccine DELETE gives `supply_used` back its `quantity_used`
 * (`return_vaccine_supply`), moving the stock and the version of the supply,
 * and answers 204 with no body.
 */
class FakeHealthServer {
  readonly supplies = new FakeSupplyServer()
  readonly vaccines = new Map<string, Row>()
  /** Every request that reached the server, as `METHOD path`. */
  readonly requests: string[] = []
  /** When set, decrease-stock answers 400 with this detail. */
  refuseStock: string | null = null

  readonly fetch = async (url: string, init?: RequestInit): Promise<Response> => {
    if (!net.reachable) throw new TypeError('Failed to fetch')
    const { pathname } = new URL(url, 'http://x')
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : {}
    this.requests.push(`${method} ${pathname}`)

    if (pathname === '/api/v1/auth/users/') return jsonResponse(200, { results: [VET] })
    if (pathname === '/api/v1/health/vaccines/' && method === 'POST') {
      const row = { ...body, id: `srv-${this.vaccines.size + 1}` }
      this.vaccines.set(row.id, row)
      return jsonResponse(201, row)
    }
    const vaccine = pathname.match(/^\/api\/v1\/health\/vaccines\/([^/]+)\/$/)
    if (vaccine && method === 'DELETE') {
      const row = this.vaccines.get(vaccine[1])!
      this.vaccines.delete(vaccine[1])
      // A negative decrease is the ENTRADA of `return_vaccine_supply`: it moves
      // the stock, `version` and `updated_at` of the supply the same way.
      this.supplies.decreaseStock(String(row.supply_used), -Number(row.quantity_used))
      return jsonResponse(204, null)
    }
    if (pathname === '/api/v1/sync/' && method === 'POST') {
      const answer = this.supplies.push(body)
      for (const record of (body.vaccine_records ?? []) as Row[]) {
        this.vaccines.set(String(record.id), record)
        answer.accepted.push(String(record.id))
      }
      return jsonResponse(200, answer)
    }
    if (pathname.endsWith('/decrease-stock/') && this.refuseStock) {
      return jsonResponse(400, { detail: this.refuseStock })
    }
    return this.supplies.fetch(url, init)
  }
}

let server: FakeHealthServer

beforeEach(async () => {
  resetFakeDb(fake)
  localStorage.clear()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  net.status = true
  net.reachable = true
  server = new FakeHealthServer()
  server.supplies.seed({
    id: 'vac-1',
    code: 'IN-1',
    name: 'Aftosa',
    category: 'vacuna',
    quantity: 10,
    min_quantity: '1.00',
    unit: 'ml',
    supplier: 'Agro',
    nota: '',
  })
  vi.mocked(fetchWithAuth).mockReset()
  vi.mocked(fetchWithAuth).mockImplementation(server.fetch)
  // The device starts in sync with the server: supplies in Dexie, a last_sync.
  await pullFromServer(fetchWithAuth)
  // The veterinarians a device that went offline had already loaded.
  localStorage.setItem(
    'terracore_vets_cache',
    JSON.stringify([{ _uuid: 'vet-1', nombre: 'Ana Ruiz', position: 'Veterinario' }]),
  )
  server.requests.length = 0
})

afterAll(() => {
  vi.useRealTimers()
})

function renderPage() {
  return render(
    <MemoryRouter>
      <SaludAnimalPage />
    </MemoryRouter>,
  )
}

/** Opens CustomSelect by the text its trigger shows and picks an option. */
async function pick(trigger: string, option: string) {
  await userEvent.click(screen.getByText(trigger))
  const drop = document.querySelector('[data-csel-drop]') as HTMLElement
  fireEvent.mouseDown(within(drop).getByText(option))
}

/** Registers a vaccination of Lucera with Aftosa, 2 ml, as a user would. */
async function registerVaccination(doseText = '2') {
  renderPage()
  await userEvent.click(await screen.findByText('Historial'))
  await userEvent.click(screen.getAllByRole('button', { name: /Nueva vacuna/ })[0])
  await screen.findByRole('heading', { name: 'Nueva vacuna' })

  await pick('Seleccionar', 'Ana Ruiz')
  // The vaccine comes from Insumos and the only one there is picked by default.
  expect(screen.getByText('Aftosa')).toBeInTheDocument()
  const dose = screen.getByDisplayValue('5')
  await userEvent.clear(dose)
  await userEvent.type(dose, doseText)
  await userEvent.click(screen.getByText('DD/MM/AAAA'))
  const calendar = document.querySelector('[data-dp-drop]') as HTMLElement
  fireEvent.mouseDown(within(calendar).getByText('28'))

  // The treatment cost is required on create; 0 is a valid cost.
  await userEvent.type(screen.getByPlaceholderText('0'), '0')

  await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
}

function outboxOf(model: string) {
  return fake.outbox.rows().filter((e) => e.model === model)
}

describe('registering a vaccination without connection', () => {
  it('takes a dose with up to 3 decimals and discounts exactly that from the stock', async () => {
    net.status = false
    net.reachable = false

    await registerVaccination('0,125')

    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Nueva vacuna' })).toBeNull())
    expect(outboxOf('vaccine_records')[0]).toMatchObject({
      payload: { vaccine_name: 'Aftosa', dose: '0.125' },
    })
    expect(Number((await fake.supplies.get('vac-1'))?.quantity)).toBe(9.875)
  })

  it.each([
    ['the device is offline', { status: false, reachable: false }],
    ['the connection drops while the app thinks it is online', { status: true, reachable: false }],
  ])('queues the record and its dose discount and closes the modal when %s', async (_, state) => {
    net.status = state.status
    net.reachable = state.reachable

    await registerVaccination()

    // The modal closes on success: no error, nothing left to save twice.
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Nueva vacuna' })).toBeNull())
    expect(await screen.findByText(/Vacunación de Lucera guardada sin conexión/)).toBeVisible()
    expect(screen.queryByText(/Failed to fetch/)).toBeNull()

    // The record and the dose discount wait in the outbox, one entry each.
    const records = outboxOf('vaccine_records')
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({
      operation: 'create',
      payload: { vaccine_name: 'Aftosa', dose: '2', animal: 'ani-1' },
    })
    const stock = outboxOf('supplies')
    expect(stock).toHaveLength(1)
    expect(stock[0]).toMatchObject({
      operation: 'update',
      record_id: 'vac-1',
      payload: { quantity: 8, quantity_base: 10 },
    })
    expect(typeof (stock[0].payload as Row).adjustment_id).toBe('string')
    expect(Number((await fake.supplies.get('vac-1'))?.quantity)).toBe(8)
    expect(server.vaccines.size).toBe(0)

    // Back online, the sync empties the outbox: one record, one discount.
    net.status = true
    net.reachable = true
    renderHook(() => useSync())

    await waitFor(() => expect(fake.outbox.store.size).toBe(0))
    expect(server.vaccines.size).toBe(1)
    expect([...server.vaccines.values()][0]).toMatchObject({ vaccine_name: 'Aftosa', dose: '2' })
    expect(server.supplies.copy('vac-1').quantity).toBe('8.00')
    await waitFor(async () =>
      expect(await fake.supplies.get('vac-1')).toMatchObject({ quantity: '8.00', _dirty: false }),
    )
  })
})

describe('registering a vaccination online', () => {
  it('keeps the record once and closes the modal when the server refuses the dose discount', async () => {
    server.refuseStock = 'Stock insuficiente. Disponible: 1.0.'

    await registerVaccination()

    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Nueva vacuna' })).toBeNull())
    expect(await screen.findByText(/Stock insuficiente\. Disponible: 1\.0\./)).toBeVisible()
    expect(server.requests.filter((r) => r === 'POST /api/v1/health/vaccines/')).toHaveLength(1)
    expect(server.vaccines.size).toBe(1)
    // A refusal is the server's answer: it is shown, never queued for /sync/.
    expect(fake.outbox.store.size).toBe(0)
    expect(server.supplies.copy('vac-1').quantity).toBe('10.00')
  })
})

describe('empty states speak to the user with tú', () => {
  it('asks to register the first vaccination when there is none', async () => {
    renderPage()
    await userEvent.click(await screen.findByText('Historial'))

    expect(await screen.findByText('Registra la primera vacunación para verla aquí.')).toBeVisible()
    expect(screen.queryByText(/Registrá/)).toBeNull()
  })

  it('asks to adjust the filters when no animal matches them', async () => {
    renderPage()
    await userEvent.click(await screen.findByText('Por animal'))
    await userEvent.type(
      screen.getByPlaceholderText('Buscar nombre, código o especie…'),
      'sin coincidencias',
    )

    // Once in the mobile cards and once in the desktop table.
    expect(await screen.findAllByText('Ajusta los filtros para ver animales.')).toHaveLength(2)
    expect(screen.queryByText(/Ajustá/)).toBeNull()
  })
})

describe('deleting a vaccination online', () => {
  it('pulls the stock the backend gave back to supply_used', async () => {
    server.supplies.seed({
      id: 'med-1',
      code: 'IN-2',
      name: 'Ivermectina',
      category: 'medicamento',
      quantity: 7,
      min_quantity: '1.00',
      unit: 'ml',
      supplier: 'Agro',
      nota: '',
    })
    const record = {
      id: 'rec-1',
      code: 'VAC-001',
      animal: 'ani-1',
      vaccine_name: 'Ivermectina',
      applied_at: '2026-09-10T08:30:00-05:00',
      expires_at: '2027-03-10',
      responsible: 'vet-1',
      result: 'exitoso',
      dose: '3.00',
      unit: 'ml',
      is_expired: false,
      is_due_soon: false,
      treatment_cost: null,
      supply_used: 'med-1',
      quantity_used: '3.00',
      version: 1,
      deleted_at: null,
    }
    server.vaccines.set('rec-1', { ...record })
    await pullFromServer(fetchWithAuth)
    await fake.vaccine_records.put({ ...record, _dirty: false })
    expect(Number((await fake.supplies.get('med-1'))?.quantity)).toBe(7)
    server.requests.length = 0

    renderPage()
    await userEvent.click(await screen.findByText('Historial'))
    await userEvent.click(await screen.findByTitle('Eliminar'))
    await screen.findByText('¿Eliminar este registro?')
    await userEvent.click(screen.getAllByRole('button', { name: 'Eliminar' }).at(-1)!)

    await waitFor(async () =>
      expect(await fake.supplies.get('med-1')).toMatchObject({ quantity: '10.00', version: 2 }),
    )
    const deleted = server.requests.indexOf('DELETE /api/v1/health/vaccines/rec-1/')
    expect(deleted).toBeGreaterThanOrEqual(0)
    expect(server.requests.indexOf('GET /api/v1/sync/', deleted)).toBeGreaterThan(deleted)
    expect(await fake.vaccine_records.get('rec-1')).toBeUndefined()
  })
})
