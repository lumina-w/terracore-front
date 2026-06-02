import { db } from './db';

type FetchFn = (url: string, options?: RequestInit) => Promise<Response>;

const SYNC_MODELS = [
  'animals', 'supplies', 'tools', 'production_batches', 'vaccine_records',
] as const;
type SyncModel = typeof SYNC_MODELS[number];

interface SyncRecord extends Record<string, unknown> {
  id: string;
  updated_at: string;
  deleted_at: string | null;
  version: number;
}

interface SyncResponse {
  server_timestamp: string;
  animals?: SyncRecord[];
  supplies?: SyncRecord[];
  tools?: SyncRecord[];
  production_batches?: SyncRecord[];
  vaccine_records?: SyncRecord[];
}

interface PushResponse {
  accepted?: Record<string, string[]>;
  conflicts?: Record<string, SyncRecord[]>;
}

interface PullCounts {
  animals: number;
  supplies: number;
  tools: number;
  production_batches: number;
  vaccine_records: number;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function table(model: SyncModel): any {
  return db[model];
}

export async function pullFromServer(fetch: FetchFn): Promise<{ pulled: PullCounts }> {
  const meta = await db.sync_meta.get('global');
  const lastSync = meta?.last_sync ?? null;
  const url = lastSync
    ? `/api/v1/sync/?last_sync=${encodeURIComponent(lastSync)}`
    : '/api/v1/sync/';

  const res = await fetch(url);
  if (!res.ok) throw new Error(`pull failed: ${res.status}`);

  const data: SyncResponse = await res.json();
  const now = new Date().toISOString();
  const counts: PullCounts = {
    animals: 0, supplies: 0, tools: 0,
    production_batches: 0, vaccine_records: 0,
  };

  for (const model of SYNC_MODELS) {
    const records: SyncRecord[] = data[model] ?? [];
    const t = table(model);

    for (const record of records) {
      // Soft delete
      if (record.deleted_at !== null) {
        await t.delete(record.id);
        counts[model]++;
        continue;
      }

      const local = await t.get(record.id);

      if (!local) {
        await t.put({ ...record, _dirty: false, _synced_at: now });
        counts[model]++;
      } else if (!local._dirty) {
        await t.put({ ...record, _dirty: false, _synced_at: now });
        counts[model]++;
      } else {
        // Conflict: compare versions (last-write-wins)
        const serverVer: number = record.version ?? 0;
        const localVer: number  = local.version  ?? 0;
        if (serverVer >= localVer) {
          // Server wins — overwrite local, remove from outbox
          await t.put({ ...record, _dirty: false, _synced_at: now });
          await db.outbox
            .where('record_id').equals(record.id)
            .and(e => e.model === model)
            .delete();
          counts[model]++;
        }
        // else client wins — keep local, will push later
      }
    }
  }

  await db.sync_meta.put({
    id: 'global',
    last_sync: data.server_timestamp ?? now,
  });

  return { pulled: counts };
}

export async function pushToServer(fetch: FetchFn): Promise<{ pushed: number; conflicts: number }> {
  const entries = await db.outbox.toArray();
  if (entries.length === 0) return { pushed: 0, conflicts: 0 };

  const now = new Date().toISOString();
  const body: Partial<Record<SyncModel, Record<string, unknown>[]>> = {};

  for (const entry of entries) {
    const model = entry.model as SyncModel;
    if (!body[model]) body[model] = [];

    const payload =
      entry.operation === 'delete'
        ? { ...entry.payload, deleted_at: entry.payload.deleted_at ?? now }
        : entry.payload;

    body[model]!.push(payload);
  }

  const res = await fetch('/api/v1/sync/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`push failed: ${res.status}`);

  const response: PushResponse = await res.json();
  const syncNow = new Date().toISOString();

  // Mark accepted records as clean and remove from outbox
  const outboxIdsToDelete: number[] = [];
  for (const entry of entries) {
    const model = entry.model as SyncModel;
    const acceptedIds: string[] = response.accepted?.[model] ?? [];
    // If server returned no accepted map, assume all accepted
    const accepted = !response.accepted || acceptedIds.includes(entry.record_id);
    if (accepted) {
      if (entry.id !== undefined) outboxIdsToDelete.push(entry.id);
      await table(model).update(entry.record_id, { _dirty: false, _synced_at: syncNow });
    }
  }
  if (outboxIdsToDelete.length > 0) {
    await db.outbox.bulkDelete(outboxIdsToDelete);
  }

  // Handle explicit conflicts: server wins
  let conflictCount = 0;
  if (response.conflicts) {
    for (const model of SYNC_MODELS) {
      const conflicts: SyncRecord[] = response.conflicts[model] ?? [];
      for (const record of conflicts) {
        await table(model).put({ ...record, _dirty: false, _synced_at: syncNow });
        await db.outbox
          .where('record_id').equals(record.id)
          .and(e => e.model === model)
          .delete();
        conflictCount++;
      }
    }
  }

  return { pushed: entries.length, conflicts: conflictCount };
}

type SyncSuccess = {
  success: true;
  pushed: number;
  conflicts: number;
  pulled: PullCounts;
};
type SyncFailure = { success: false; error: string };

export async function syncAll(fetch: FetchFn): Promise<SyncSuccess | SyncFailure> {
  try {
    const pushResult = await pushToServer(fetch);
    const pullResult = await pullFromServer(fetch);
    return { success: true, ...pushResult, ...pullResult };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[TerraCore] sync failed:', message);
    return { success: false, error: message };
  }
}
