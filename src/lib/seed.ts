import { db } from './db';
import type { fetchWithAuth as FetchWithAuth } from '@/services/auth';

type FetchFn = typeof FetchWithAuth;

interface SyncResponse {
  server_timestamp: string;
  animals:            Record<string, unknown>[];
  supplies:           Record<string, unknown>[];
  tools:              Record<string, unknown>[];
  production_batches: Record<string, unknown>[];
  vaccine_records:    Record<string, unknown>[];
}

interface SeedResult {
  success: true;
  counts: {
    animals: number;
    supplies: number;
    tools: number;
    production_batches: number;
    vaccine_records: number;
  };
}

interface SeedError {
  success: false;
  error: string;
}

function attachSyncFields<T extends Record<string, unknown>>(record: T) {
  return {
    ...record,
    _dirty: false,
    _synced_at: new Date().toISOString(),
  };
}

export async function seedLocalDB(fetch: FetchFn): Promise<SeedResult | SeedError> {
  try {
    const res = await fetch('/api/v1/sync/');
    if (!res.ok) throw new Error(`sync returned ${res.status}`);

    const data: SyncResponse = await res.json();
    const now = new Date().toISOString();

    const animals            = (data.animals            ?? []).map(attachSyncFields);
    const supplies           = (data.supplies           ?? []).map(attachSyncFields);
    const tools              = (data.tools              ?? []).map(attachSyncFields);
    const production_batches = (data.production_batches ?? []).map(attachSyncFields);
    const vaccine_records    = (data.vaccine_records    ?? []).map(attachSyncFields);

    await db.transaction('rw',
      [db.animals, db.supplies, db.tools, db.production_batches, db.vaccine_records, db.sync_meta],
      async () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await db.animals.bulkPut(animals as any);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await db.supplies.bulkPut(supplies as any);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await db.tools.bulkPut(tools as any);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await db.production_batches.bulkPut(production_batches as any);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await db.vaccine_records.bulkPut(vaccine_records as any);
        await db.sync_meta.put({
          id: 'global',
          last_sync: data.server_timestamp ?? now,
        });
      }
    );

    return {
      success: true,
      counts: {
        animals:            animals.length,
        supplies:           supplies.length,
        tools:              tools.length,
        production_batches: production_batches.length,
        vaccine_records:    vaccine_records.length,
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[TerraCore] seedLocalDB failed:', message);
    return { success: false, error: message };
  }
}

export async function isDBSeeded(): Promise<boolean> {
  try {
    const meta = await db.sync_meta.get('global');
    return !!meta && meta.last_sync !== null;
  } catch {
    return false;
  }
}
