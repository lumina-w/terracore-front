import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/lib/db'
import { offlineMutation } from '@/lib/offlineMutation'
import { fetchWithAuth } from '@/services/auth'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'

const BASE = '/api/v1/production/movements'
const json = { 'Content-Type': 'application/json' }

export type MovementKind = 'salida' | 'ajuste'

/** Why part of a batch left it. A sale is not here: it is a `Sale` of Finanzas. */
export const EXIT_REASONS = ['consumo_interno', 'perdida', 'donacion', 'otro'] as const
export type ExitReason = (typeof EXIT_REASONS)[number]

export const EXIT_REASON_LABEL: Record<ExitReason | 'correccion' | 'venta', string> = {
  venta: 'Venta',
  consumo_interno: 'Consumo interno',
  perdida: 'Pérdida o descarte',
  donacion: 'Donación',
  otro: 'Otro',
  correccion: 'Ajuste de existencias',
}

export interface BatchMovement {
  id: string
  batch: string
  kind: MovementKind
  reason: ExitReason | 'correccion'
  reasonDetail: string
  /** Positive for an exit; signed for an adjustment. */
  quantity: number
  date: string
  note: string
  /** UUID of whoever recorded it, once the server has it. */
  createdBy?: string
  pending?: boolean
}

export interface MovementDraft {
  batch: string
  kind: MovementKind
  reason: ExitReason | 'correccion'
  reasonDetail: string
  quantity: number
  date: string
  note: string
}

/** What a batch's exits and adjustments changed: exits subtract, adjustments add. */
export function batchMovementsDelta(movements: BatchMovement[], batchId: string): number {
  const delta = movements
    .filter((m) => m.batch === batchId)
    .reduce((sum, m) => sum + (m.kind === 'salida' ? -m.quantity : m.quantity), 0)
  return Math.round(delta * 1000) / 1000
}

/**
 * Exits and stock adjustments of production batches, offline-first like the
 * money records: REST online, the outbox offline, Dexie on screen either way.
 * A movement is never edited: it is deleted and recorded again.
 */
export function useBatchMovements() {
  const isOnline = useOnlineStatus()
  const rows = useLiveQuery(() => db.batch_movements.filter((r) => !r.deleted_at).toArray(), [])

  const movements = useMemo<BatchMovement[]>(
    () =>
      (rows ?? []).map((r) => ({
        id: r.id,
        batch: r.batch,
        kind: r.kind,
        reason: r.reason as BatchMovement['reason'],
        reasonDetail: r.reason_detail ?? '',
        quantity: Number(r.quantity ?? 0),
        date: r.date,
        note: r.note ?? '',
        createdBy: typeof r.created_by === 'string' ? r.created_by : undefined,
        pending: r._dirty === true ? true : undefined,
      })),
    [rows],
  )

  const create = async (d: MovementDraft) => {
    const id = crypto.randomUUID()
    const payload = {
      batch: d.batch,
      kind: d.kind,
      reason: d.reason,
      reason_detail: d.reasonDetail.trim(),
      quantity: String(d.quantity),
      date: d.date,
      note: d.note.trim(),
    }
    await offlineMutation({
      model: 'batch_movements',
      operation: 'create',
      record_id: id,
      payload: { ...payload, id, created_at: new Date().toISOString() },
      apiCall: () =>
        fetchWithAuth(`${BASE}/`, { method: 'POST', headers: json, body: JSON.stringify(payload) }),
      isOnline,
    })
  }

  const remove = async (id: string) => {
    await offlineMutation({
      model: 'batch_movements',
      operation: 'delete',
      record_id: id,
      payload: { id },
      apiCall: () => fetchWithAuth(`${BASE}/${id}/`, { method: 'DELETE' }),
      isOnline,
    })
  }

  return { movements, loading: rows === undefined, create, remove }
}
