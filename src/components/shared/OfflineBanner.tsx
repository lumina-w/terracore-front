import { StatusBanner } from '@/components/ui/status-banner'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { useStaleData } from '@/lib/apiCache'

/**
 * One notice for the whole app, above every screen. Offline, every module keeps
 * saving (the records in Dexie, the rest in the queue of deferred actions) and
 * syncs when the connection returns; only card payments need the network. The
 * same notice appears when the browser says it is online but the server could
 * not be reached and a screen is showing saved data.
 */
export function OfflineBanner() {
  const isOnline = useOnlineStatus()
  const showingSavedData = useStaleData()

  if (isOnline && !showingSavedData) return null

  return (
    <StatusBanner tone="warning" icon="wifi-off">
      {isOnline
        ? 'No pudimos conectar con el servidor. Mostrando los últimos datos guardados.'
        : 'Sin conexión. Trabajas con los datos guardados en este dispositivo. Todos los módulos siguen guardando y se sincronizan al volver la señal; solo los pagos con tarjeta necesitan internet.'}
    </StatusBanner>
  )
}
