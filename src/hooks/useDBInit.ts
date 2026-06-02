import { useState, useEffect, useRef } from 'react';
import { fetchWithAuth } from '@/services/auth';
import { seedLocalDB, isDBSeeded } from '@/lib/seed';
import { useOnlineStatus } from './useOnlineStatus';

export type DBStatus = 'idle' | 'loading' | 'seeding' | 'ready' | 'offline-no-data';

export function useDBInit(enabled: boolean) {
  const [status, setStatus] = useState<DBStatus>('idle');
  const [error, setError]   = useState<string | null>(null);
  const initiated           = useRef(false);
  const isOnline            = useOnlineStatus();

  useEffect(() => {
    if (!enabled || initiated.current) return;
    initiated.current = true;
    setStatus('loading');

    async function init() {
      const seeded = await isDBSeeded();

      if (seeded) {
        setStatus('ready');
        return;
      }

      if (!navigator.onLine) {
        setStatus('offline-no-data');
        return;
      }

      setStatus('seeding');
      const result = await seedLocalDB(fetchWithAuth);

      if (result.success) {
        setStatus('ready');
      } else {
        setError(result.error);
        setStatus('ready'); // degraded but allow online usage
      }
    }

    init();
  }, [enabled]);

  // If user comes back online while waiting for first seed, retry
  useEffect(() => {
    if (status === 'offline-no-data' && isOnline) {
      setStatus('seeding');
      seedLocalDB(fetchWithAuth).then(result => {
        if (result.success) {
          setStatus('ready');
        } else {
          setError(result.error);
          setStatus('ready');
        }
      });
    }
  }, [isOnline, status]);

  return { status, error };
}
