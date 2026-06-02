import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';

export function OfflineBanner() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="shrink-0 flex items-center gap-2 px-4 py-2 bg-amber-900 text-white text-sm z-50 transition-all duration-300 animate-tc-fade-up">
      <WifiOff size={15} strokeWidth={1.75} className="shrink-0" />
      <span>Sin conexión — los cambios se guardarán automáticamente cuando vuelva la señal</span>
    </div>
  );
}
