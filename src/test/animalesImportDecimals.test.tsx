import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

// The Animales import read the weight with `Number(raw.replace(/[^\d.-]/g, ''))`:
// every character that is not a digit or a point was dropped, so "445,5" was
// imported as 4455 kg, and the price went through the same expression. Both are
// now read with `parseDecimalInput`, the two-decimal sibling of the parser of the
// Insumos quantities (`parseQuantityText`): a decimal comma or point works, and a
// cell that is ambiguous or not a number is a row error, not a wrong figure. The rows of
// a CSV, of an Excel sheet and of an import made offline all come out of the same
// parser, so each path is checked on what leaves the device.
vi.mock('@/lib/db', async () => (await import('./fakeDexie')).fakeDbModule())
vi.mock('dexie-react-hooks', async () => (await import('./liveQuery')).liveQueryModule())
vi.mock('@/components/layout/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/components/shared/ScopeBadge', () => ({ ScopeBadge: () => null }))
vi.mock('@/hooks/useModuleAccess', () => ({
  useModuleAccess: () => ({
    animals: true,
    crops: true,
    supplies: true,
    healthAnimals: true,
    production: true,
    dashboard: true,
    tools: true,
    finance: true,
    facilities: true,
    csvImport: true,
    csvExport: true,
  }),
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
vi.mock('@/services/csvActivity', () => ({ logCsvActivity: vi.fn(), logCsvImport: vi.fn() }))
vi.mock('@/services/exportRequest', () => ({
  checkExportApproval: vi.fn(),
  consumeExportApproval: vi.fn(),
  requestExport: vi.fn(),
}))
vi.mock('@/lib/afterImport', () => ({ syncAfterImport: vi.fn() }))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({
    facilityId: 'fac-1',
    setFacilityId: vi.fn(),
    activeFacility: null,
    facilities: [
      { id: 'fac-1', name: 'Establo norte', type: 'farm', address: '', is_active: true },
      { id: 'fac-2', name: 'Corral 2', type: 'pen', address: '', is_active: true },
    ],
    loading: false,
  }),
}))
vi.mock('@/hooks/useAnimales', () => ({ useAnimales: vi.fn() }))
vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))
vi.mock('@/services/auth', async () => {
  const actual = await vi.importActual<object>('@/services/auth')
  return { ...actual, fetchWithAuth: vi.fn(), fetchAllPages: vi.fn(async () => []) }
})

import { db } from '@/lib/db'
import { fetchWithAuth } from '@/services/auth'
import { useAnimales } from '@/hooks/useAnimales'
import { useRole } from '@/hooks/useRole'
import { parseQuantityText } from '@/lib/quantity'
import { parsePesoCSV, parsePrecioAdqCSV } from '@/features/animales/animalesService'
import { AnimalesPage } from '@/features/animales/animales-page'
import { buildXlsx, type Cell, XLSX_PARSE_TIMEOUT } from './xlsxFixture'
import { jsonResponse, resetFakeDb, type FakeDb } from './fakeDexie'
import { openImportExport } from './importExportMenu'

const fake = db as unknown as FakeDb
const noop = vi.fn()

const HEADER = [
  'ID',
  'Nombre',
  'Tipo',
  'Especie',
  'Raza',
  'Sexo',
  'Finalidad',
  'Peso',
  'Ubicación',
  'Sede',
  'Salud',
  'Nacimiento',
  'Madre',
  'Precio adq.',
  'Fecha adq.',
  'Notas',
]

/** One row of the template with its weight (and price) as the test writes them. */
function animalRow(id: string, peso: Cell, precio: Cell = '2500000'): Cell[] {
  return [
    id,
    `Animal ${id}`,
    'Bovino',
    '',
    'Holstein',
    'Hembra',
    'Leche',
    peso,
    'Potrero 1',
    'Establo norte',
    'Saludable',
    '2024-03-21',
    '',
    precio,
    '2024-04-01',
    '',
  ]
}

function csvCell(v: Cell): string {
  const s = v == null ? '' : String(v)
  return /[,"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function csvFile(rows: Cell[][]): File {
  const text = [HEADER, ...rows].map((r) => r.map(csvCell).join(',')).join('\n')
  return new File([text], 'animales.csv', { type: 'text/csv' })
}

function xlsxFile(rows: Cell[][]): File {
  return new File([buildXlsx([HEADER, ...rows]) as BlobPart], 'animales.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
}

async function upload(file: File) {
  render(
    <MemoryRouter>
      <AnimalesPage />
    </MemoryRouter>,
  )
  await openImportExport()
  await userEvent.click(await screen.findByText('Importar CSV o Excel'))
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  await userEvent.upload(input, file)
}

function importRequests() {
  return vi.mocked(fetchWithAuth).mock.calls.filter(([url]) => String(url).endsWith('/import/'))
}

/** The rows the page sent to `POST /animals/import/`, as the API gets them. */
function sentRecords(): Record<string, unknown>[] {
  const [call] = importRequests()
  expect(call).toBeDefined()
  return JSON.parse(String(call[1]?.body)).records
}

function weights(records: Record<string, unknown>[]) {
  return Object.fromEntries(records.map((r) => [r.code, r.weight_kg]))
}

beforeEach(() => {
  resetFakeDb(fake)
  vi.mocked(useAnimales).mockReturnValue({
    animals: [],
    total: 0,
    loading: false,
    error: null,
    load: noop,
    refetch: noop,
    create: noop,
    update: noop,
    registerExit: noop,
    revertExit: noop,
    remove: noop,
    bulkDelete: noop,
  })
  vi.mocked(useRole).mockReturnValue({
    role: 'admin',
    currentUserName: 'ana',
    currentUserId: '1',
    isAdmin: true,
    canWrite: true,
    canDelete: true,
    canExport: true,
    canImport: true,
  })
  vi.mocked(fetchWithAuth)
    .mockReset()
    .mockResolvedValue(jsonResponse(201, { status: 'SUCCESS', created: 3, message: 'ok' }))
})

afterEach(() => vi.restoreAllMocks())

describe('parsePesoCSV', () => {
  it.each([
    ['445', 445],
    ['445,5', 445.5],
    ['445,50', 445.5],
    ['445.5', 445.5],
    ['445.50', 445.5],
    ['0,5', 0.5],
    ['0', 0],
    [' 445,5 ', 445.5],
    ['1.500,25', 1500.25],
    ['1,500.25', 1500.25],
    ['2.500.000', 2500000],
    ['2,500,000', 2500000],
    ['2.500.000,5', 2500000.5],
  ])('reads %j as %d', (raw, expected) => {
    expect(parsePesoCSV(raw)).toBe(expected)
  })

  it.each([
    // Thousands to one reader, decimals to another: never guessed.
    '1.500',
    '1,500',
    '445,125',
    '445.125',
    '0.125',
    // Not one number.
    '445 kg',
    '$445',
    'abc',
    '-5',
    '4,4,5',
    '4.4.5',
    '1e3',
    '12,',
    ',5',
    '',
    '   ',
  ])('refuses %j', (raw) => {
    expect(parsePesoCSV(raw)).toBeNull()
  })

  it('keeps two decimals: the three of a quantity stay with parseQuantityText', () => {
    expect(parseQuantityText('1,500')).toBe(1.5)
    expect(parseQuantityText('0.125')).toBe(0.125)
    expect(parseQuantityText('1.500')).toBeNull()
  })
})

describe('the weight and the price of an imported animal', () => {
  it('a decimal comma is a decimal, not a digit', () => {
    expect(parsePesoCSV('445,5')).toBe(445.5)
    expect(parsePrecioAdqCSV('2500000,50')).toBe(2500000.5)
  })

  it('a point works as it always did', () => {
    expect(parsePesoCSV('445.5')).toBe(445.5)
    expect(parsePrecioAdqCSV('2500000.5')).toBe(2500000.5)
  })

  it('an ambiguous or unreadable cell is null, for the caller to report', () => {
    expect(parsePesoCSV('1.500')).toBeNull()
    expect(parsePesoCSV('445 kg')).toBeNull()
    expect(parsePrecioAdqCSV('1.500')).toBeNull()
    expect(parsePrecioAdqCSV('$2500000')).toBeNull()
  })

  it('the price also reads the thousands separators people write', () => {
    expect(parsePrecioAdqCSV('2.500.000')).toBe(2500000)
    expect(parsePrecioAdqCSV('2,500,000')).toBe(2500000)
  })
})

describe('Animales import from a CSV', () => {
  it('sends the weight with its decimals and reports the cells it cannot read', async () => {
    await upload(
      csvFile([
        animalRow('BOV-001', '445,5'),
        animalRow('BOV-002', '445.5'),
        animalRow('BOV-003', '445'),
        animalRow('BOV-004', '1.500'),
        animalRow('BOV-005', '445 kg'),
        animalRow('BOV-006', 'pesado'),
      ]),
    )

    // The first upload of the file also loads the page and the import modal, which
    // under a full parallel run can take longer than the default second.
    for (const bad of ['1.500', '445 kg', 'pesado']) {
      expect(
        await screen.findByText(
          `Columna Peso: "${bad}" debe ser un número con máximo 2 decimales`,
          { exact: false },
          { timeout: 5000 },
        ),
      ).toBeInTheDocument()
    }

    await userEvent.click(await screen.findByText('Importar 3 filas'))
    await waitFor(() => expect(importRequests()).toHaveLength(1))

    expect(weights(sentRecords())).toEqual({
      'BOV-001': '445.5',
      'BOV-002': '445.5',
      'BOV-003': '445',
    })
  })

  it('reads the price the same way: a comma is a decimal and an ambiguous cell is a row error', async () => {
    await upload(
      csvFile([
        animalRow('BOV-001', '445', '2500000,50'),
        animalRow('BOV-002', '445', '2.500.000'),
        animalRow('BOV-003', '445', '1.500'),
      ]),
    )

    expect(
      await screen.findByText('Columna Precio_adq: "1.500" no es un número válido', {
        exact: false,
      }),
    ).toBeInTheDocument()

    await userEvent.click(await screen.findByRole('button', { name: 'Importar 2 filas' }))
    await waitFor(() => expect(importRequests()).toHaveLength(1))

    const prices = Object.fromEntries(sentRecords().map((r) => [r.code, r.purchase_price]))
    expect(prices).toEqual({ 'BOV-001': 2500000.5, 'BOV-002': 2500000 })
  })

  it('still reports an empty weight as required, not as a bad number', async () => {
    await upload(csvFile([animalRow('BOV-001', ''), animalRow('BOV-002', '445,5')]))

    expect(
      await screen.findByText('Columna Peso: vacío, requerido', { exact: false }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Importar 1 fila' })).toBeInTheDocument()
  })
})

describe('Animales import from an Excel workbook', () => {
  // `readImportFile` loads the parser on demand; loading it here keeps that cold
  // import out of the time the assertions wait for.
  beforeAll(async () => {
    await import('read-excel-file/browser')
  })

  it('reads a numeric cell and a text cell alike, and reports the ones it cannot read', async () => {
    await upload(
      xlsxFile([
        // A number cell: Excel hands over 445.5 whatever the regional format shows.
        animalRow('BOV-001', 445.5, 2500000),
        // Text cells, as typed by someone whose Excel did not take them for numbers.
        animalRow('BOV-002', '445,5'),
        animalRow('BOV-003', '445.5'),
        animalRow('BOV-004', '1.500'),
        animalRow('BOV-005', 'sin pesar'),
      ]),
    )

    // The workbook is unzipped and parsed before any row error shows up, which on the
    // single shared CI runner, under a full parallel run, took longer than the default second.
    for (const bad of ['1.500', 'sin pesar']) {
      expect(
        await screen.findByText(
          `Columna Peso: "${bad}" debe ser un número con máximo 2 decimales`,
          { exact: false },
          { timeout: XLSX_PARSE_TIMEOUT },
        ),
      ).toBeInTheDocument()
    }

    await userEvent.click(await screen.findByRole('button', { name: 'Importar 3 filas' }))
    await waitFor(() => expect(importRequests()).toHaveLength(1))

    expect(weights(sentRecords())).toEqual({
      'BOV-001': '445.5',
      'BOV-002': '445.5',
      'BOV-003': '445.5',
    })
  })
})

describe('Animales import without a connection', () => {
  it('queues each readable row with its real weight and none of the others', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)

    await upload(
      csvFile([
        animalRow('BOV-001', '445,5'),
        animalRow('BOV-002', '445.5'),
        animalRow('BOV-003', '1.500'),
        animalRow('BOV-004', 'pesado'),
      ]),
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Importar 2 filas' }))

    await waitFor(async () => {
      const entries = await fake.outbox.toArray()
      expect(entries.filter((entry) => entry.model === 'animals')).toHaveLength(2)
    })
    expect(importRequests()).toHaveLength(0)
    const queued = (await fake.outbox.toArray()).filter((entry) => entry.model === 'animals')
    expect(queued.every((e) => e.model === 'animals' && e.operation === 'create')).toBe(true)
    expect(weights(queued.map((e) => e.payload as Record<string, unknown>))).toEqual({
      'BOV-001': '445.5',
      'BOV-002': '445.5',
    })
    // The rows the user sees offline carry the same figure the server will get.
    const stored = await fake.animals.toArray()
    expect(stored.map((r) => r.weight_kg).sort()).toEqual(['445.5', '445.5'])
  })

  it('does the same from an Excel workbook', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)

    await upload(xlsxFile([animalRow('BOV-001', '445,5'), animalRow('BOV-002', '1.500')]))
    await userEvent.click(await screen.findByRole('button', { name: 'Importar 1 fila' }))

    await waitFor(async () => {
      const entries = await fake.outbox.toArray()
      expect(entries.filter((entry) => entry.model === 'animals')).toHaveLength(1)
    })
    const [entry] = (await fake.outbox.toArray()).filter((item) => item.model === 'animals')
    expect(entry.payload).toMatchObject({ code: 'BOV-001', weight_kg: '445.5' })
  })
})
