import { db } from './db'

type OutboxModel = 'animals' | 'supplies' | 'tools' | 'production_batches' | 'vaccine_records'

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

  if (existing) {
    await db.outbox.update(existing.id!, {
      operation,
      payload,
      created_at: new Date().toISOString(),
      attempts: 0,
      last_error: null,
    })
  } else {
    await db.outbox.add({
      model,
      operation,
      record_id,
      payload,
      created_at: new Date().toISOString(),
      attempts: 0,
      last_error: null,
    })
  }

  // Mark the record as dirty in its table
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (db[model] as any).update(record_id, { _dirty: true })
}
