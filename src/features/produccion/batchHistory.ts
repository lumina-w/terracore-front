import type { BatchStatus, LoteProd } from '@/features/produccion/types'
import { EXIT_REASON_LABEL, type BatchMovement } from '@/hooks/useBatchMovements'

/**
 * The state of a batch as the device sees it: voided, out of stock once nothing is left to
 * sell or give out, available otherwise. The server's status is not enough on its own: a
 * sale or an exit recorded here changes it before the server recalculates it.
 */
export function batchState(batch: LoteProd, available: number): BatchStatus {
  if (batch.voidedAt || batch.estado === 'anulado') return 'anulado'
  return available <= 0 ? 'agotado' : 'disponible'
}

export type BatchHistoryKind = 'entrada' | 'salida' | 'ajuste'

/** One stock movement of a batch, the way Insumos lists the movements of a supply. */
export interface BatchHistoryRow {
  id: string
  batchId: string
  batchCode: string
  batchName?: string
  producto: string
  unidad: string
  date: string
  kind: BatchHistoryKind
  /** What the movement moved, always positive: the kind says which way. */
  quantity: number
  before: number
  after: number
  reason: string
  /** The note written with the movement (exit, adjustment or sale), empty when none. */
  note: string
  /** UUID of whoever recorded it, when known. */
  user: string
}

interface SaleLike {
  id: string
  date: string
  batch: string | null
  quantity: number
  customer: string
  notes?: string
}

const ORDER: Record<BatchHistoryKind, number> = { entrada: 0, ajuste: 1, salida: 2 }
const round = (n: number) => Math.round(n * 1000) / 1000

interface StockEvent {
  id: string
  date: string
  kind: BatchHistoryKind
  /** Signed change of the batch stock. */
  delta: number
  reason: string
  note?: string
  user: string
}

/**
 * Every stock movement of the batches, newest first: the batch itself (Producción registrada),
 * its sales, exits and adjustments, and its voiding, each with the stock before and after it.
 */
export function buildBatchHistory(
  batches: LoteProd[],
  sales: SaleLike[],
  movements: (BatchMovement & { createdBy?: string })[],
): BatchHistoryRow[] {
  const rows: (BatchHistoryRow & { seq: number })[] = []
  for (const b of batches) {
    const entry: StockEvent = {
      id: `${b._uuid}:entrada`,
      date: b.fecha,
      kind: 'entrada',
      delta: b.cantidad,
      reason: 'Producción registrada',
      user: b.responsable ?? '',
    }
    const events: StockEvent[] = [
      entry,
      ...sales
        .filter((s) => s.batch === b._uuid)
        .map((s): StockEvent => ({
          id: `sale:${s.id}`,
          date: s.date,
          kind: 'salida',
          delta: -s.quantity,
          reason: s.customer ? `Venta a ${s.customer}` : EXIT_REASON_LABEL.venta,
          note: s.notes ?? '',
          user: '',
        })),
      ...movements
        .filter((m) => m.batch === b._uuid)
        .map((m): StockEvent => ({
          id: `movement:${m.id}`,
          date: m.date,
          kind: m.kind,
          // An exit is stored positive; an adjustment carries its own sign.
          delta: m.kind === 'salida' ? -m.quantity : m.quantity,
          reason:
            m.kind === 'ajuste'
              ? [EXIT_REASON_LABEL.correccion, m.reasonDetail].filter(Boolean).join(': ')
              : m.reason === 'otro'
                ? m.reasonDetail || EXIT_REASON_LABEL.otro
                : EXIT_REASON_LABEL[m.reason],
          note: m.note ?? '',
          user: m.createdBy ?? '',
        })),
    ].sort((x, y) => x.date.localeCompare(y.date) || ORDER[x.kind] - ORDER[y.kind])
    if (b.voidedAt) {
      events.push({
        id: `${b._uuid}:anulacion`,
        date: b.voidedAt,
        kind: 'salida',
        delta: Number.NaN,
        reason: b.voidReason ? `Anulación: ${b.voidReason}` : 'Anulación',
        user: '',
      })
    }

    let stock = 0
    for (const e of events) {
      const before = stock
      // Voiding takes out whatever was left.
      stock = Number.isNaN(e.delta) ? 0 : round(stock + e.delta)
      rows.push({
        id: e.id,
        batchId: b._uuid,
        batchCode: b.id,
        batchName: b.nombre ?? '',
        producto: b.producto,
        unidad: b.unidad,
        date: e.date,
        kind: e.kind,
        quantity: Math.abs(round(stock - before)),
        before,
        after: stock,
        reason: e.reason,
        note: e.note ?? '',
        user: e.user,
        seq: rows.length,
      })
    }
  }
  return rows
    .sort((x, y) => y.date.localeCompare(x.date) || y.seq - x.seq)
    .map(({ seq: _seq, ...r }) => r)
}
