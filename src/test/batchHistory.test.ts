import { describe, it, expect } from 'vitest'
import { batchState, buildBatchHistory } from '@/features/produccion/batchHistory'
import type { LoteProd } from '@/features/produccion/types'
import type { BatchMovement } from '@/hooks/useBatchMovements'

const batch = (over: Partial<LoteProd> = {}): LoteProd =>
  ({
    _uuid: 'b1',
    id: 'LP-001',
    producto: 'Leche',
    unidad: 'L',
    cantidad: 100,
    fecha: '2026-11-01',
    responsable: 'u1',
    estado: 'disponible',
    voidedAt: null,
    voidReason: '',
    ...over,
  }) as LoteProd

const exit = (over: Partial<BatchMovement>): BatchMovement => ({
  id: 'm1',
  batch: 'b1',
  kind: 'salida',
  reason: 'perdida',
  reasonDetail: '',
  quantity: 10,
  date: '2026-11-03',
  note: '',
  ...over,
})

describe('batchState', () => {
  it('reads the stock on the device, not only the server status', () => {
    expect(batchState(batch(), 0)).toBe('agotado')
    expect(batchState(batch({ estado: 'agotado' }), 5)).toBe('disponible')
    expect(batchState(batch({ voidedAt: '2026-11-05' }), 50)).toBe('anulado')
  })
})

describe('buildBatchHistory', () => {
  it('lists the entry, sales, exits and adjustments newest first with the stock around each', () => {
    const rows = buildBatchHistory(
      [batch()],
      [{ id: 's1', date: '2026-11-02', batch: 'b1', quantity: 30, customer: 'Ana' }],
      [
        exit({}),
        exit({
          id: 'm2',
          kind: 'ajuste',
          reason: 'correccion',
          quantity: -5,
          reasonDetail: 'Conteo',
          date: '2026-11-04',
        }),
      ],
    )
    expect(rows.map((r) => [r.reason, r.before, r.after])).toEqual([
      ['Ajuste de existencias: Conteo', 60, 55],
      ['Pérdida o descarte', 70, 60],
      ['Venta a Ana', 100, 70],
      ['Producción registrada', 0, 100],
    ])
    expect(rows[3]).toMatchObject({ kind: 'entrada', quantity: 100, user: 'u1' })
  })

  it('carries the note of each exit and sale for the Notas column', () => {
    const rows = buildBatchHistory(
      [batch()],
      [
        {
          id: 's1',
          date: '2026-11-02',
          batch: 'b1',
          quantity: 5,
          customer: 'Ana',
          notes: 'Pago contado',
        },
      ],
      [exit({ note: 'Se regó el tanque' })],
    )
    expect(rows.map((r) => r.note)).toEqual(['Se regó el tanque', 'Pago contado', ''])
  })

  it('takes out what was left when the batch is voided', () => {
    const rows = buildBatchHistory(
      [batch({ voidedAt: '2026-11-06', voidReason: 'Error de carga' })],
      [],
      [exit({})],
    )
    expect(rows[0]).toMatchObject({
      reason: 'Anulación: Error de carga',
      kind: 'salida',
      quantity: 90,
      before: 90,
      after: 0,
    })
  })
})
