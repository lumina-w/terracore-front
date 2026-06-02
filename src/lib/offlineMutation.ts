import { addToOutbox } from './outbox';
import { db } from './db';

type Model = 'animals' | 'supplies' | 'tools' | 'production_batches' | 'vaccine_records';

interface MutationOptions {
  model: Model;
  operation: 'create' | 'update' | 'delete';
  record_id: string;
  payload: Record<string, unknown>;
  apiCall: () => Promise<Response>;
  onSuccess?: (serverRecord: unknown) => void;
  isOnline: boolean;
}

type MutationResult =
  | { success: true; data?: unknown; offline?: boolean }
  | { success: false; offline?: boolean };

export async function offlineMutation(opts: MutationOptions): Promise<MutationResult> {
  const { model, operation, record_id, payload, apiCall, onSuccess, isOnline } = opts;
  const now = new Date().toISOString();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const t = db[model] as any;

  if (isOnline) {
    try {
      const res = await apiCall();
      if (!res.ok) throw new Error(await res.text().catch(() => String(res.status)));

      const serverRecord =
        operation !== 'delete' ? await res.json().catch(() => null) : null;

      if (operation === 'delete') {
        await t.delete(record_id);
      } else if (serverRecord) {
        await t.put({ ...serverRecord, _dirty: false, _synced_at: now });
      }
      onSuccess?.(serverRecord);
      return { success: true, data: serverRecord };
    } catch {
      // API failed while online — fall back to outbox
      await addToOutbox(model, operation, record_id, payload);
      if (operation !== 'delete') {
        await t.put({
          ...payload,
          id: record_id,
          _dirty: true,
          _synced_at: null,
          updated_at: now,
          deleted_at: null,
        });
      }
      return { success: false, offline: true };
    }
  }

  // Offline path
  await addToOutbox(model, operation, record_id, payload);
  if (operation !== 'delete') {
    await t.put({
      ...payload,
      id: record_id,
      _dirty: true,
      _synced_at: null,
      updated_at: now,
      deleted_at: null,
      version: typeof payload.version === 'number' ? payload.version : 1,
    });
  } else {
    await t.delete(record_id);
  }
  return { success: true, offline: true };
}
