import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { act, render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

// A crop's cycle: closing it (reason, date, cause, note), reopening it, partial
// losses, how they travel to the server and how they read back from Dexie.

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
vi.mock('dexie-react-hooks', async () => (await import('@/test/liveQuery')).liveQueryModule())
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({ facilityId: null, facilities: [] }),
}))
const online = vi.hoisted(() => ({ value: false }))
vi.mock('@/hooks/useOnlineStatus', () => ({ useOnlineStatus: () => online.value }))
vi.mock('@/services/auth', () => ({ fetchWithAuth: vi.fn(), getStoredToken: () => null }))
vi.mock('@/lib/dates', async (orig) => ({
  ...(await orig<typeof import('@/lib/dates')>()),
  todayInBogota: () => '2026-06-15',
}))

import { db } from '@/lib/db'
import { fetchWithAuth } from '@/services/auth'
import { useCultivos } from '@/hooks/useCultivos'
import {
  closurePayload,
  cropFromRow,
  filterCropsLocally,
  partialLossesPayload,
  reopenPayload,
} from '@/features/cultivos/cultivosService'
import { CloseCycleModal, PartialLossModal } from '@/features/cultivos/cycleModals'
import {
  activeArea,
  batchAfterClosureError,
  cropsForBatch,
  lostArea,
  type Crop,
} from '@/features/cultivos/types'
import { jsonResponse, resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb

function crop(over: Partial<Crop> = {}): Crop {
  return {
    id: 'c1',
    code: 'CER-001',
    type: 'cereales',
    name: 'Maíz',
    variety: 'ICA',
    area_hectares: '3.00',
    planting_date: '2026-02-01',
    planting_cost: '0',
    maintenance_cost: '0',
    status: 'activo',
    close_reason: null,
    closed_at: null,
    loss_cause: '',
    close_note: '',
    partial_losses: [],
    location: 'Lote 1',
    facility: null,
    note: '',
    ...over,
  }
}

function row(id: string, over: Record<string, unknown> = {}) {
  return {
    id,
    code: 'CER-001',
    type: 'cereales',
    name: 'Maíz',
    location: 'Lote 1',
    variety: 'ICA',
    area_hectares: '3.00',
    planting_date: '2026-02-01',
    status: 'activo',
    facility: null,
    note: '',
    version: 2,
    updated_at: '2026-09-01T00:00:00Z',
    deleted_at: null,
    _dirty: false,
    _synced_at: '2026-09-01T00:00:00Z',
    created_at: '2026-09-01T00:00:00Z',
    ...over,
  }
}

beforeEach(() => {
  resetFakeDb(fake)
  vi.mocked(fetchWithAuth).mockReset()
  online.value = false
})
afterEach(() => vi.restoreAllMocks())

describe('crop cycle payloads and rows', () => {
  it('sends the closure with the status the server will derive', () => {
    expect(
      closurePayload({
        reason: 'perdida_total',
        closedAt: '2026-05-01',
        lossCause: 'clima',
        note: ' Granizo ',
      }),
    ).toEqual({
      close_reason: 'perdida_total',
      closed_at: '2026-05-01',
      loss_cause: 'clima',
      close_note: 'Granizo',
      status: 'perdido',
    })
    // A cause only belongs to a total loss.
    expect(
      closurePayload({
        reason: 'renovacion',
        closedAt: '2026-05-01',
        lossCause: 'clima',
        note: '',
      }),
    ).toMatchObject({ loss_cause: '', status: 'otro' })
    expect(reopenPayload()).toEqual({
      close_reason: null,
      closed_at: null,
      loss_cause: '',
      close_note: '',
      status: 'activo',
    })
  })

  it('writes partial losses with two decimals and trimmed notes', () => {
    expect(
      partialLossesPayload([
        { date: '2026-03-01', area_hectares: '0.5', cause: 'clima', note: ' x ' },
      ]),
    ).toEqual({
      partial_losses: [{ date: '2026-03-01', area_hectares: '0.50', cause: 'clima', note: 'x' }],
    })
  })

  it('reads a row from before the closure as an open cycle with no losses', () => {
    const c = cropFromRow(row('a'))
    expect(c).toMatchObject({
      close_reason: null,
      closed_at: null,
      loss_cause: '',
      close_note: '',
      partial_losses: [],
    })
  })

  it('reads the closure and the losses, and leaves out what it does not know', () => {
    const c = cropFromRow(
      row('a', {
        close_reason: 'perdida_total',
        closed_at: '2026-05-01',
        loss_cause: 'plaga_enfermedad',
        partial_losses: [{ date: '2026-03-01', area_hectares: '0.50', cause: 'raro' }, 'basura'],
      }),
    )
    expect(c.close_reason).toBe('perdida_total')
    expect(c.loss_cause).toBe('plaga_enfermedad')
    expect(c.partial_losses).toEqual([
      { date: '2026-03-01', area_hectares: '0.50', cause: 'otra', note: '' },
    ])
    expect(cropFromRow(row('b', { close_reason: 'inventado' })).close_reason).toBeNull()
  })

  it('counts the area in production: minus the partial losses, none once closed', () => {
    const open = crop({
      partial_losses: [
        { date: '2026-03-01', area_hectares: '0.50', cause: 'clima', note: '' },
        { date: '2026-04-01', area_hectares: '0.25', cause: 'clima', note: '' },
      ],
    })
    expect(lostArea(open)).toBe(0.75)
    expect(activeArea(open)).toBe(2.25)
    expect(activeArea({ ...open, close_reason: 'cosecha_final' })).toBe(0)
  })

  it('filters open and closed cycles like ?closed=', () => {
    const list = [crop(), crop({ id: 'c2', close_reason: 'cosecha_final' })]
    expect(filterCropsLocally(list, { closed: false }).map((c) => c.id)).toEqual(['c1'])
    expect(filterCropsLocally(list, { closed: true }).map((c) => c.id)).toEqual(['c2'])
    expect(filterCropsLocally(list)).toHaveLength(2)
  })
})

describe('useCultivos cycle actions', () => {
  it('offline: closing queues the update and the row shows the closed cycle', async () => {
    await fake.crops.put(row('a'))
    const { result } = renderHook(() => useCultivos())
    await waitFor(() => expect(result.current.crops).toHaveLength(1))

    await act(async () => {
      await result.current.closeCycle('a', {
        reason: 'cosecha_final',
        closedAt: '2026-06-01',
        lossCause: '',
        note: '',
      })
    })

    expect(fetchWithAuth).not.toHaveBeenCalled()
    const [entry] = await fake.outbox.toArray()
    expect(entry).toMatchObject({ model: 'crops', operation: 'update', record_id: 'a' })
    expect(entry.payload).toMatchObject({
      close_reason: 'cosecha_final',
      closed_at: '2026-06-01',
      version: 2,
    })
    await waitFor(() =>
      expect(result.current.crops[0]).toMatchObject({
        close_reason: 'cosecha_final',
        status: 'cosechado',
        _dirty: true,
      }),
    )
  })

  it('offline: reopening clears the closure on the device', async () => {
    await fake.crops.put(
      row('a', { close_reason: 'perdida_total', closed_at: '2026-05-01', status: 'perdido' }),
    )
    const { result } = renderHook(() => useCultivos())
    await waitFor(() => expect(result.current.crops).toHaveLength(1))

    await act(async () => {
      await result.current.reopenCycle('a')
    })

    await waitFor(() =>
      expect(result.current.crops[0]).toMatchObject({
        close_reason: null,
        closed_at: null,
        status: 'activo',
      }),
    )
  })

  it('online: partial losses go in one PATCH with the whole list', async () => {
    online.value = true
    await fake.crops.put(row('a'))
    vi.mocked(fetchWithAuth).mockResolvedValue(jsonResponse(200, row('a', { version: 3 })))
    const { result } = renderHook(() => useCultivos())
    await waitFor(() => expect(result.current.crops).toHaveLength(1))

    await act(async () => {
      await result.current.savePartialLosses('a', [
        { date: '2026-03-01', area_hectares: '1', cause: 'clima', note: '' },
      ])
    })

    const [url, init] = vi.mocked(fetchWithAuth).mock.calls[0]
    expect(url).toBe('/api/v1/crops/a/')
    expect(init).toMatchObject({ method: 'PATCH' })
    expect(JSON.parse(String(init?.body))).toEqual({
      partial_losses: [{ date: '2026-03-01', area_hectares: '1.00', cause: 'clima', note: '' }],
    })
  })
})

describe('CloseCycleModal', () => {
  it('closes as a final harvest today by default', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn().mockResolvedValue(undefined)
    render(<CloseCycleModal crop={crop()} onCancel={vi.fn()} onConfirm={onConfirm} />)

    await user.click(screen.getByRole('button', { name: 'Cerrar ciclo' }))

    expect(onConfirm).toHaveBeenCalledWith({
      reason: 'cosecha_final',
      closedAt: '2026-06-15',
      lossCause: '',
      note: '',
    })
  })

  it('asks for the cause of a total loss and the note of "Otro"', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn().mockResolvedValue(undefined)
    render(<CloseCycleModal crop={crop()} onCancel={vi.fn()} onConfirm={onConfirm} />)
    const submit = screen.getByRole('button', { name: 'Cerrar ciclo' })

    await user.click(document.getElementById('close-reason') as HTMLElement)
    await user.click(screen.getByRole('button', { name: 'Pérdida total' }))
    expect(submit).toBeDisabled()
    await user.click(document.getElementById('close-cause') as HTMLElement)
    await user.click(screen.getByRole('button', { name: 'Plaga o enfermedad' }))
    expect(submit).toBeEnabled()

    await user.click(document.getElementById('close-reason') as HTMLElement)
    await user.click(screen.getByRole('button', { name: 'Otro' }))
    expect(screen.queryByText('Causa de la pérdida')).not.toBeInTheDocument()
    expect(submit).toBeDisabled()
    await user.type(screen.getByLabelText(/Notas/), 'Se arrendó el lote')
    await user.click(submit)

    expect(onConfirm).toHaveBeenCalledWith({
      reason: 'otro',
      closedAt: '2026-06-15',
      lossCause: '',
      note: 'Se arrendó el lote',
    })
  })
})

describe('PartialLossModal', () => {
  it('refuses to lose all that is left: that is a total loss', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn().mockResolvedValue(undefined)
    render(
      <PartialLossModal
        crop={crop({
          partial_losses: [{ date: '2026-03-01', area_hectares: '1.00', cause: 'clima', note: '' }],
        })}
        onCancel={vi.fn()}
        onConfirm={onConfirm}
      />,
    )
    const submit = screen.getByRole('button', { name: 'Registrar pérdida' })

    await user.type(screen.getByLabelText(/Hectáreas perdidas/), '2')
    expect(screen.getByText(/Quedan 2 ha en producción/)).toBeInTheDocument()
    expect(submit).toBeDisabled()

    await user.clear(screen.getByLabelText(/Hectáreas perdidas/))
    await user.type(screen.getByLabelText(/Hectáreas perdidas/), '0,5')
    await user.click(document.getElementById('loss-cause') as HTMLElement)
    await user.click(screen.getByRole('button', { name: 'Clima' }))
    await user.type(screen.getByLabelText(/Notas/), ' Helada ')
    await user.click(submit)

    expect(onConfirm).toHaveBeenCalledWith({
      date: '2026-06-15',
      area_hectares: '0.50',
      cause: 'clima',
      note: 'Helada',
    })
  })
})

describe('a batch of Producción and a closed cycle', () => {
  const open = crop({ id: 'open' })
  const closed = crop({ id: 'closed', code: 'CER-002', closed_at: '2026-05-01' })

  it('offers only the crops whose cycle was open on the batch date, plus the linked one', () => {
    const ids = (date: string, linked = '') =>
      cropsForBatch([open, closed], date, linked).map((c) => c.id)
    expect(ids('2026-05-01')).toEqual(['open', 'closed'])
    expect(ids('2026-05-02')).toEqual(['open'])
    expect(ids('2026-05-02', 'closed')).toEqual(['open', 'closed'])
    expect(ids('')).toEqual(['open', 'closed'])
  })

  it('explains why a batch cannot come after the closing day', () => {
    expect(batchAfterClosureError(closed, '2026-05-02')).toBe(
      'CER-002 cerró su ciclo el 01/05/2026: el lote no puede ser posterior.',
    )
    expect(batchAfterClosureError(closed, '2026-05-01')).toBeNull()
    expect(batchAfterClosureError(open, '2026-12-01')).toBeNull()
    expect(batchAfterClosureError(undefined, '2026-12-01')).toBeNull()
  })
})
