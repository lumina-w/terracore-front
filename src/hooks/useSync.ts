import { useCallback, useEffect, useRef, useState } from 'react';
import { useOnlineStatus } from './useOnlineStatus';
import { syncAll } from '@/lib/sync';
import { fetchWithAuth } from '@/services/auth';
import { db } from '@/lib/db';

interface SyncState {
  isSyncing: boolean;
  lastSync: string | null;
  pendingCount: number;
  lastError: string | null;
}

export function useSync() {
  const isOnline = useOnlineStatus();
  const isSyncingRef = useRef(false);
  const intervalRef  = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  const [state, setState] = useState<SyncState>({
    isSyncing: false,
    lastSync: null,
    pendingCount: 0,
    lastError: null,
  });

  const updatePendingCount = useCallback(async () => {
    const count = await db.outbox.count();
    setState(prev => ({ ...prev, pendingCount: count }));
  }, []);

  const sync = useCallback(async () => {
    if (!navigator.onLine || isSyncingRef.current) return;

    isSyncingRef.current = true;
    setState(prev => ({ ...prev, isSyncing: true, lastError: null }));

    const result = await syncAll(fetchWithAuth);
    const meta = await db.sync_meta.get('global');

    isSyncingRef.current = false;
    setState(prev => ({
      ...prev,
      isSyncing: false,
      lastSync: meta?.last_sync ?? null,
      lastError: result.success ? null : result.error,
    }));

    await updatePendingCount();
  }, [updatePendingCount]);

  // Keep a stable ref to sync so the interval always calls the latest version
  const syncRef = useRef(sync);
  useEffect(() => { syncRef.current = sync; }, [sync]);

  // Auto-sync: immediate on connect, then every 60 s
  useEffect(() => {
    if (!isOnline) {
      clearInterval(intervalRef.current);
      return;
    }
    syncRef.current();
    intervalRef.current = setInterval(() => syncRef.current(), 60_000);
    return () => clearInterval(intervalRef.current);
  }, [isOnline]);

  // Load initial state from Dexie
  useEffect(() => {
    updatePendingCount();
    db.sync_meta.get('global').then(meta => {
      if (meta?.last_sync) {
        setState(prev => ({ ...prev, lastSync: meta.last_sync }));
      }
    });
  }, [updatePendingCount]);

  return { ...state, sync, isOnline };
}
