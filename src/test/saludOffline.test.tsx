import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'
import { fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

// Salud Animal end to end with the real hooks (useSaludAnimal, useInsumos,
// useSync), the outbox and the sync against a fake backend: registering a
// vaccination with and without connection, and deleting one. The server moves
// the stock of a vaccination (its `supply_used` and its dose); this client
// never sends a stock request for one, it only shows the effect meanwhile.
//
// Only Date is faked, so every "today" of the page is the same day wherever
// the suite runs, and the timers of the page and of the sync keep running.
vi.hoisted(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-09-15T15:00:00Z'))
})

/** `exited_at` of Lucera, for the tests of an animal that left the herd. */
const lucera = vi.hoisted(() => ({ exitedAt: null as string | null }))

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
        exited_at: lucera.exitedAt,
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
import { readLiveSupplies } from '@/lib/localEffects'
import { useSync } from '@/hooks/useSync'
import { SaludAnimalPage } from '@/features/salud-animal/salud-animal-page'
import { jsonResponse, resetFakeDb, type FakeDb } from './fakeDexie'
import { FakeSupplyServer } from './fakeSupplyServer'

const fake = db as unknown as FakeDb

type Row = Record<string, unknown>

const VET = { id: 'vet-1', code: 'USR-1', full_name: 'Ana Ruiz', position: 'Veterinario' }

/**
 * The endpoints Salud Animal reaches, following the backend: the supply rules
 * come from `FakeSupplyServer`. Creating a vaccine record (POST or `/sync/`)
 * discounts its applied dose from the `vacuna` supply named like the vaccine
 * (`discount_vaccine_dose`): it keeps on the record what it took, says so in
 * `dose_decreased` and, without enough stock, saves the record and takes
 * nothing. Deleting one (DELETE or `/sync/`) gives back `quantity_used` to
 * `supply_used` and `dose_quantity_used` to `dose_supply`, and the DELETE
 * answers 204 with no body.
 */
class FakeHealthServer {
  readonly supplies = new FakeSupplyServer()
  readonly vaccines = new Map<string, Row>()
  /** Every request that reached the server, as `METHOD path`. */
  readonly requests: string[] = []

  /** What a record took at creation: stock and `updated_at` move, `version` does not. */
  private consume(id: string, quantity: number) {
    const row = this.supplies.rows.get(id)!
    this.supplies.decreaseStock(id, quantity)
    row.version = Number(row.version) - 1
  }

  /** `discount_vaccine_dose`: the `dose_decreased` block, or null when no supply matches. */
  private discountDose(record: Row): Row | null {
    const dose = Number(record.dose ?? 0)
    if (!(dose > 0) || record.skip_dose_discount === true) return null
    const supply = [...this.supplies.rows.values()].find(
      (row) => !row.deleted_at && row.category === 'vacuna' && row.name === record.vaccine_name,
    )
    if (!supply) return null
    const info = { supply_id: String(supply.id), supply_name: String(supply.name) }
    if (supply.id === record.supply_used) {
      return { ...info, discounted: false, reason: 'same_supply' }
    }
    const available = Number(supply.quantity)
    if (available < dose) {
      return {
        ...info,
        discounted: false,
        reason: 'insufficient_stock',
        available,
        requested: dose,
        unit: supply.unit,
      }
    }
    this.consume(String(supply.id), dose)
    record.dose_supply = supply.id
    record.dose_quantity_used = dose.toFixed(3)
    return {
      ...info,
      discounted: true,
      quantity_decreased: dose,
      remaining: Number(supply.quantity),
      unit: supply.unit,
    }
  }

  private create(body: Row, id: string): { row: Row; dose: Row | null } {
    const row: Row = { ...body, id, dose_supply: null, dose_quantity_used: null }
    delete row.skip_dose_discount
    const dose = this.discountDose(row)
    this.vaccines.set(id, row)
    return { row, dose }
  }

  /** `return_vaccine_stock`: an ENTRADA to each supply, which moves its `version` too. */
  private remove(id: string) {
    const row = this.vaccines.get(id)
    if (!row) return
    this.vaccines.delete(id)
    if (row.supply_used && row.quantity_used) {
      this.supplies.decreaseStock(String(row.supply_used), -Number(row.quantity_used))
    }
    if (row.dose_supply && row.dose_quantity_used) {
      this.supplies.decreaseStock(String(row.dose_supply), -Number(row.dose_quantity_used))
    }
  }

  readonly fetch = async (url: string, init?: RequestInit): Promise<Response> => {
    if (!net.reachable) throw new TypeError('Failed to fetch')
    const { pathname } = new URL(url, 'http://x')
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : {}
    this.requests.push(`${method} ${pathname}`)

    if (pathname === '/api/v1/auth/users/') return jsonResponse(200, { results: [VET] })
    if (pathname === '/api/v1/health/vaccines/' && method === 'POST') {
      const { row, dose } = this.create(body, `srv-${this.vaccines.size + 1}`)
      return jsonResponse(201, dose ? { ...row, dose_decreased: dose } : row)
    }
    const vaccine = pathname.match(/^\/api\/v1\/health\/vaccines\/([^/]+)\/$/)
    if (vaccine && method === 'DELETE') {
      this.remove(vaccine[1])
      return jsonResponse(204, null)
    }
    if (pathname === '/api/v1/sync/' && method === 'POST') {
      const answer: ReturnType<FakeSupplyServer['push']> & { warnings: Row[] } = {
        ...this.supplies.push(body),
        warnings: [],
      }
      for (const record of (body.vaccine_records ?? []) as Row[]) {
        const id = String(record.id)
        if (record.deleted_at) {
          this.remove(id)
        } else if (!this.vaccines.has(id)) {
          const { dose } = this.create(record, id)
          if (dose?.reason === 'insufficient_stock') {
            answer.warnings.push({
              model: 'vaccine_records',
              id,
              code: 'dose_not_discounted',
              detail: `La vacunación se registró, pero la dosis no se descontó de '${dose.supply_name}': tienes ${dose.available} ${dose.unit} y la dosis usa ${dose.requested} ${dose.unit}. Ajusta el stock en Insumos.`,
            })
          }
        }
        answer.accepted.push(id)
      }
      return jsonResponse(200, answer)
    }
    return this.supplies.fetch(url, init)
  }
}

let server: FakeHealthServer

beforeEach(async () => {
  resetFakeDb(fake)
  lucera.exitedAt = null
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
  const drop = document.querySelector('[data-cs-drop]') as HTMLElement
  fireEvent.mouseDown(within(drop).getByText(option))
}

/**
 * Picks a day of the month on screen in the calendar a date trigger opens. The
 * form is the last thing on the page (a portal), so its trigger is the last
 * match when the list behind shows the same date.
 */
async function pickDay(trigger: string, day: string) {
  await userEvent.click(screen.getAllByText(trigger).at(-1)!)
  const calendar = document.querySelector('[data-dp-drop]') as HTMLElement
  fireEvent.mouseDown(within(calendar).getByText(day))
}

/**
 * Fills the form to register a vaccination of Lucera with Aftosa, 2 ml,
 * applied today (15/09/2026), as a user would. The next dose is a day of
 * this month.
 */
async function fillVaccination(doseText = '2', nextDoseDay = '28') {
  renderPage()
  // Nueva vacuna lives in the page header of the Por animal tab, like Insumos.
  await userEvent.click(await screen.findByText('Por animal'))
  await userEvent.click(screen.getAllByRole('button', { name: /Nueva vacuna/ })[0])
  await screen.findByRole('heading', { name: 'Nuevo evento de salud' })

  await pick('Seleccionar', 'Ana Ruiz')
  // The vaccine comes from Insumos and the only one there is picked by default.
  expect(screen.getByText('Aftosa')).toBeInTheDocument()
  const dose = screen.getByDisplayValue('5')
  await userEvent.clear(dose)
  await userEvent.type(dose, doseText)
  await pickDay('DD/MM/AAAA', nextDoseDay)

  // What the dose takes from the vaccine's stock shows read-only, in its unit.
  expect(screen.getByTestId('dose-discount')).toHaveTextContent(/de Aftosa/)

  // The extra cost is required on create; 0 is a valid cost.
  await userEvent.type(screen.getByPlaceholderText('0'), '0')
}

  await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
}

function outboxOf(model: string) {
  return fake.outbox.rows().filter((e) => e.model === model)
}

/** The stock of a supply as Insumos shows it: the row plus what still waits to sync. */
async function shownStock(id: string): Promise<number> {
  const row = (await readLiveSupplies()).find((r) => r.id === id)
  return Number(row?.quantity)
}

function stockRequests() {
  return server.requests.filter((r) => /stock/.test(r))
}

describe('registering a vaccination without connection', () => {
  it('takes a dose with up to 3 decimals and shows that discount provisionally', async () => {
    net.status = false
    net.reachable = false

    await registerVaccination('0,125')

    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Nuevo evento de salud' })).toBeNull(),
    )
    const [entry] = outboxOf('vaccine_records')
    expect(entry).toMatchObject({
      payload: { vaccine_name: 'Aftosa', dose: '0.125', dose_supply: 'vac-1' },
    })
    // The push discounts it on the server; until then it is a local effect.
    const effects = await fake.local_effects.toArray()
    expect(effects).toHaveLength(1)
    expect(effects[0].lines).toEqual([{ supply_id: 'vac-1', delta: -0.125 }])
  })

  it.each([
    ['the device is offline', { status: false, reachable: false }],
    ['the connection drops while the app thinks it is online', { status: true, reachable: false }],
  ])('queues only the record, which carries its product, when %s', async (_, state) => {
    net.status = state.status
    net.reachable = state.reachable

    await registerVaccination()

    // The modal closes on success: no error, nothing left to save twice.
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Nuevo evento de salud' })).toBeNull(),
    )
    expect(await screen.findByText(/Vacunación de Lucera guardada sin conexión/)).toBeVisible()
    expect(screen.queryByText(/Failed to fetch/)).toBeNull()

    // One entry: the server discounts `dose_supply` when it creates the record,
    // so no separate stock adjustment travels with it.
    const records = outboxOf('vaccine_records')
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({
      operation: 'create',
      payload: { vaccine_name: 'Aftosa', dose: '2', animal: 'ani-1', dose_supply: 'vac-1' },
    })
    expect(outboxOf('supplies')).toHaveLength(0)
    expect(server.vaccines.size).toBe(0)

    net.status = true
    net.reachable = true
    renderHook(() => useSync())

    await waitFor(() => expect(fake.outbox.store.size).toBe(0))
    expect(server.vaccines.size).toBe(1)
    expect([...server.vaccines.values()][0]).toMatchObject({
      vaccine_name: 'Aftosa',
      dose: '2',
      dose_supply: 'vac-1',
    })
  })
})

describe('registering a vaccination online', () => {
  it('sends the product with the record and never calls decrease-stock', async () => {
    await registerVaccination()

    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Nuevo evento de salud' })).toBeNull(),
    )
    expect(server.requests.filter((r) => r === 'POST /api/v1/health/vaccines/')).toHaveLength(1)
    expect(server.requests.some((r) => r.includes('decrease-stock'))).toBe(false)
    expect([...server.vaccines.values()][0]).toMatchObject({ dose_supply: 'vac-1' })
    expect(fake.outbox.store.size).toBe(0)
  })
})

describe('empty states speak to the user with tú', () => {
  it('asks to register the first vaccination when there is none', async () => {
    renderPage()
    await userEvent.click(await screen.findByText('Historial'))

    expect(
      await screen.findByText('Agrega tu primer evento o impórtalos desde una plantilla.'),
    ).toBeVisible()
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
    expect(
      await screen.findAllByText('No hay registros que coincidan con los filtros.'),
    ).toHaveLength(2)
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

describe('an animal that left the herd', () => {
  it('takes no event dated after the day it left', async () => {
    lucera.exitedAt = '2026-09-10'
    renderPage()
    await userEvent.click(await screen.findByText('Por animal'))
    await userEvent.click(screen.getAllByRole('button', { name: /Nueva vacuna/ })[0])
    await screen.findByRole('heading', { name: 'Nuevo evento de salud' })

    // The form opens on today, five days after the exit.
    expect(
      screen.getByText(/El animal salió del hato el 10\/09\/2026: la fecha no puede ser posterior/),
    ).toBeVisible()
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled()
  })
})
