import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
vi.mock('dexie-react-hooks', async () => (await import('@/test/liveQuery')).liveQueryModule())
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(async () => new Response('[]', { status: 200 })),
  getStoredToken: () => null,
  getCurrentUserUuid: () => 'u-1',
}))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({
    facilityId: null,
    facilities: [{ id: 'f1', name: 'Finca Norte', is_active: true }],
  }),
  useFacilityChoice: () => false,
}))
vi.mock('@/hooks/useUsuarios', () => ({
  useUsuarios: () => ({
    usuarios: [
      {
        _uuid: 'u-1',
        id: 'USR-001',
        nombre: 'Ana Gómez',
        correo: 'ana@finca.co',
        rol: 'operador',
        activo: true,
        telefono: '',
        documento: '',
        ultimoAcceso: '2026-11-15T10:00:00Z',
        ultimoAccesoVisible: true,
        creadoEn: '2026-01-01T00:00:00Z',
        sedes: ['f1'],
      },
    ],
    loading: false,
  }),
}))
vi.mock('@/features/finance/format', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/finance/format')>()
  return { ...actual, todayISO: () => '2026-11-16' }
})
vi.mock('@/lib/dates', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/dates')>()
  return { ...actual, todayInBogota: () => '2026-11-16' }
})

import { db } from '@/lib/db'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'
import {
  mergeWorkEntries,
  validateWorkerEligibility,
  type ModuleWorkEntry,
} from '@/features/finance/personnelHours'
import { PersonnelTab } from '@/features/finance/PersonnelTab'
import { ExpenseForm } from '@/features/finance/ExpensesTab'
import {
  fromBackend as saludFromBackend,
  toBackend as saludToBackend,
} from '@/features/salud-animal/saludService'
import type { Usuario } from '@/features/usuarios/types'
import type { Worker } from '@/features/finance/moneyTypes'

const fake = db as unknown as FakeDb
const tab = { creating: false, onCreatingChange: () => {} }

const baseUsuario: Usuario = {
  _uuid: 'u-1',
  id: 'USR-001',
  nombre: 'Ana Gómez',
  correo: 'ana@finca.co',
  rol: 'Operario',
  activo: true,
  telefono: '',
  documento: '',
  ultimoAcceso: '2026-11-15T10:00:00Z',
  ultimoAccesoVisible: true,
  position: '',
  company_direction: '',
  farm_name: '',
  nit: '',
  avatar: null,
  ingreso: '2026-01-01',
  createdAt: '2026-01-01T00:00:00Z',
}

const baseWorker: Worker = {
  id: 'w-1',
  name: 'Ana Gómez',
  facility: 'f1',
  document: '',
  phone: '',
  user: 'u-1',
  payType: 'jornal',
  rate: 50000,
  isActive: true,
  notes: '',
}

beforeEach(() => {
  resetFakeDb(fake)
})

describe('Validación de elegibilidad de trabajadores y horas por módulo', () => {
  it('rechaza trabajadores sin usuario en Usuarios', () => {
    const res = validateWorkerEligibility(
      'w-no-user',
      [{ ...baseWorker, id: 'w-no-user', user: null }],
      [baseUsuario],
      [],
    )
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.reason).toMatch(/Usuarios/i)
  })

  it('rechaza usuarios que nunca han ingresado al sistema (sin last_login)', () => {
    const entries: ModuleWorkEntry[] = [
      {
        id: 'prod:b1',
        source: 'produccion',
        userId: 'u-1',
        workerId: 'w-1',
        facility: 'f1',
        date: '2026-11-10',
        hours: 4,
        activity: 'Producción · L-01',
        batch: 'b1',
        healthEvent: null,
        notes: '',
        createdAt: '',
      },
    ]
    const res = validateWorkerEligibility(
      'w-1',
      [baseWorker],
      [{ ...baseUsuario, ultimoAcceso: '' }],
      entries,
    )
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.reason).toMatch(/ingresado al sistema/i)
  })

  it('rechaza usuarios sin horas de trabajo en Producción o Salud Animal', () => {
    const res = validateWorkerEligibility('w-1', [baseWorker], [baseUsuario], [])
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.reason).toMatch(/horas de trabajo/i)
  })

  it('acepta usuarios activos que han ingresado y tienen horas en Producción o Salud Animal', () => {
    const entries = mergeWorkEntries(
      [
        {
          id: 'salud:h1',
          source: 'salud',
          userId: 'u-1',
          workerId: null,
          facility: 'f1',
          date: '2026-11-12',
          hours: 2.5,
          activity: 'Vacunación (VAC-001)',
          batch: null,
          healthEvent: 'h1',
          notes: '',
          createdAt: '',
        },
      ],
      [],
      [baseWorker],
    )
    expect(entries[0].workerId).toBe('w-1')
    const res = validateWorkerEligibility('w-1', [baseWorker], [baseUsuario], entries)
    expect(res).toEqual({ ok: true })
  })
})

describe('Salud animal hours_worked mapping', () => {
  it('mapea hours_worked <-> horas en saludService', () => {
    const rec = saludFromBackend({
      id: 'h1',
      code: 'VAC-001',
      event_type: 'vacunacion',
      animal: 'a1',
      vaccine_name: 'Aftosa',
      applied_at: '2026-11-10T08:00:00Z',
      expires_at: null,
      responsible: 'u-1',
      hours_worked: '3.50',
      result: 'exitoso',
      dose: '5',
      unit: 'ml',
    })
    expect(rec.horas).toBe(3.5)

    const payload = saludToBackend(rec)
    expect(payload.hours_worked).toBe('3.5')
  })
})

describe('PersonnelTab y PersonnelCharts con horas de Producción y Salud Animal', () => {
  it('filtra KPIs y gráficos por Este mes por defecto y actualiza títulos y datos al cambiar el período', async () => {
    const base = { facility: 'f1', version: 1, deleted_at: null }
    await fake.workers.add({
      ...base,
      id: 'w-1',
      name: 'Ana Gómez',
      document: '',
      phone: '',
      user: 'u-1',
      pay_type: 'jornal',
      rate: '50000',
      is_active: true,
      notes: '',
    })
    await fake.production_batches.add({
      ...base,
      id: 'b-nov',
      code: 'L-NOV',
      name: 'Ordeño',
      date: '2026-11-10',
      responsible: 'u-1',
      hours_worked: '4',
      voided_at: null,
    })
    await fake.vaccine_records.add({
      ...base,
      id: 'h-sep',
      code: 'VAC-09',
      event_type: 'vacunacion',
      animal: 'a-1',
      vaccine_name: 'Aftosa',
      applied_at: '2026-09-05T09:00:00Z',
      responsible: 'u-1',
      hours_worked: '2.5',
    })
    await fake.expenses.add({
      ...base,
      id: 'exp-sep',
      date: '2026-09-08',
      category: 'jornal',
      description: 'Jornal septiembre',
      amount: '50000',
      worker: 'w-1',
      supplier: null,
      batch: null,
      health_events: [],
      period_start: null,
      period_end: null,
      notes: '',
    })

    const { fireEvent } = await import('@testing-library/react')
    render(<PersonnelTab {...tab} />)

    // Este mes (noviembre): KPIs, gráficos y tabla dicen "de este mes" y solo incluyen noviembre (4 h, $0).
    expect(await screen.findByText('Producción · L-NOV')).toBeInTheDocument()
    expect(screen.getByText('Horas registradas de este mes')).toBeInTheDocument()
    expect(screen.getByText('Costo de personal de este mes')).toBeInTheDocument()
    expect(screen.getAllByText('Horas trabajadas de este mes').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText(/1 registro\(s\) en este mes · 4 h en total/)).toBeInTheDocument()
    expect(
      screen.getByText(
        /1 trabajador\(es\) · Este listado no se ve afectado por los filtros de tiempo\./,
      ),
    ).toBeInTheDocument()
    const horasHeading = screen.getAllByRole('heading', {
      name: 'Horas trabajadas de este mes',
    })[1]
    const trabajadoresHeading = screen.getByRole('heading', { name: 'Trabajadores' })
    expect(
      horasHeading.compareDocumentPosition(trabajadoresHeading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(screen.getByText('Gastos de personal de este mes')).toBeInTheDocument()
    expect(screen.queryByText('$ 50.000')).toBeNull()

    // Al cambiar a Personalizado conserva "del período (DD/MM/YYYY - DD/MM/YYYY)".
    fireEvent.click(screen.getByRole('button', { name: 'Período de personal' }))
    fireEvent.click(await screen.findByText('Personalizado'))

    expect(
      (await screen.findAllByText('Horas trabajadas del período (01/11/2026 - 16/11/2026)')).length,
    ).toBeGreaterThanOrEqual(2)
    expect(
      screen.getByText('Gastos de personal del período (01/11/2026 - 16/11/2026)'),
    ).toBeInTheDocument()

    // Al cambiar a "Todo" incluye también septiembre ($ 50.000 y VAC-09).
    fireEvent.click(screen.getByRole('button', { name: 'Período de personal' }))
    fireEvent.click(await screen.findByText('Todo'))

    expect((await screen.findAllByText('Horas trabajadas en total')).length).toBeGreaterThanOrEqual(
      2,
    )
    expect(screen.getByText(/2 registro\(s\) en total · 6,5 h en total/)).toBeInTheDocument()
    expect(screen.getByText('Gastos de personal en total')).toBeInTheDocument()
    expect(screen.getAllByText(/VAC-09/).length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('$ 50.000').length).toBeGreaterThanOrEqual(1)
  })
})

describe('ExpenseForm validación de horas en Producción o Salud Animal', () => {
  const draftBase = {
    category: 'jornal' as const,
    description: 'Pago jornal',
    facility: 'f1',
    date: '2026-11-16',
    periodStart: null,
    periodEnd: null,
    amount: 50000,
    worker: null as string | null,
    supplier: null,
    batch: null,
    healthEvents: [],
    notes: '',
  }

  it('impide guardar un gasto de personal sin trabajador o sin horas en Producción/Salud Animal', async () => {
    const onSave = vi.fn(async () => {})
    const first = render(
      <ExpenseForm
        initial={draftBase}
        title="Nuevo gasto"
        workers={[baseWorker]}
        onClose={() => {}}
        onSave={onSave}
      />,
    )

    // Trabajador is a required field, so the form keeps Guardar disabled until it is chosen.
    const save = screen.getByRole('button', { name: /guardar/i })
    expect(save).toBeDisabled()
    fireEvent.click(save)
    expect(onSave).not.toHaveBeenCalled()
    first.unmount()

    render(
      <ExpenseForm
        initial={{ ...draftBase, worker: 'w-1' }}
        title="Nuevo gasto"
        workers={[baseWorker]}
        onClose={() => {}}
        onSave={onSave}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /guardar/i }))
    expect(
      await screen.findByText(
        'Este usuario no tiene horas de trabajo registradas en Producción o Salud Animal.',
      ),
    ).toBeInTheDocument()
    expect(onSave).not.toHaveBeenCalled()
  })

  it('permite guardar el gasto cuando el trabajador tiene horas registradas en Producción', async () => {
    await fake.production_batches.add({
      id: 'b-1',
      facility: 'f1',
      version: 1,
      deleted_at: null,
      voided_at: null,
      code: 'L-01',
      name: 'Ordeño',
      date: '2026-11-10',
      responsible: 'u-1',
      hours_worked: '4',
    })

    const onSave = vi.fn(async () => {})
    render(
      <ExpenseForm
        initial={{ ...draftBase, worker: 'w-1' }}
        title="Nuevo gasto"
        workers={[baseWorker]}
        onClose={() => {}}
        onSave={onSave}
      />,
    )

    await waitFor(() => expect(screen.getByRole('button', { name: /guardar/i })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: /guardar/i }))
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
  })
})
