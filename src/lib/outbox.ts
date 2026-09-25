import { db } from './db'

type OutboxModel = 'animals' | 'supplies' | 'tools' | 'production_batches' | 'vaccine_records'

function definedOnly(payload: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(payload).filter(([, v]) => v !== undefined))
}

function versionOf(source: unknown): number | undefined {
  const v = (source as { version?: unknown } | undefined)?.version
  return typeof v === 'number' ? v : undefined
}

/**
 * Queues a local write for `POST /sync/`.
 *
 * The entry carries the `version` the record had when it was first edited
 * offline. The server compares it with its own and only applies the change if
 * nobody moved the record since; without it the server assumes 1 and treats
 * any second edit of a synced record as stale.
 *
 * A record created offline and then deleted before it synced never reached the
 * server: both entries cancel out and nothing is sent. Any other edit is merged
 * into the pending entry, so a field changed in an earlier offline edit is not
 * dropped by a later one.
 */
export async function addToOutbox(
  model: OutboxModel,
  operation: 'create' | 'update' | 'delete',
  record_id: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const existing = await db.outbox
    .where('record_id')
    .equals(record_id)
    .and((e) => e.model === model)
    .first()

  if (existing?.operation === 'create' && operation === 'delete') {
    await db.outbox.delete(existing.id!)
    return
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const t = db[model] as any
  const local = await t.get(record_id)
  const merged = { ...(existing?.payload ?? {}), ...definedOnly(payload) }
  const version = versionOf(payload) ?? versionOf(existing?.payload) ?? versionOf(local)
  const entryPayload = version === undefined ? merged : { ...merged, version }
  // An edit of a record that has not synced yet is still its creation.
  const entryOperation = existing?.operation === 'create' ? 'create' : operation

  if (existing) {
    await db.outbox.update(existing.id!, {
      operation: entryOperation,
      payload: entryPayload,
      created_at: new Date().toISOString(),
      attempts: 0,
      last_error: null,
    })
  } else {
    await db.outbox.add({
      model,
      operation: entryOperation,
      record_id,
      payload: entryPayload,
      created_at: new Date().toISOString(),
      attempts: 0,
      last_error: null,
    })
  }

  // Mark the record as dirty in its table
  await t.update(record_id, { _dirty: true })
}
