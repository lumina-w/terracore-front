import { StatusBanner } from '@/components/ui/status-banner'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { useStaleData } from '@/lib/apiCache'

/**
 * The only connection notice in the app, right under the header. Offline, every
 * module keeps saving (the records in Dexie, the rest in the queue of deferred
 * actions) and syncs when the connection returns, so screens do not repeat it:
 * this strip also carries the caveats they used to show on their own (finance
 * figures computed on the device, the actions that need the network). The same
 * strip appears when the browser says it is online but the server could not be
 * reached and a screen is showing saved data.
 */
export function OfflineBanner() {
  const isOnline = useOnlineStatus()
  const showingSavedData = useStaleData()

  if (isOnline && !showingSavedData) return null

  return (
    <StatusBanner tone="warning" icon="wifi-off">
      {isOnline
        ? 'No pudimos conectar con el servidor. Mostrando los últimos datos guardados.'
        : 'Sin conexión. Trabajas con los datos guardados en este dispositivo: todos los módulos siguen guardando y se sincronizan al volver la señal. Mientras tanto las cifras de Finanzas son aproximadas, y cambiar la contraseña o pagar con tarjeta necesitan internet.'}
    </StatusBanner>
  )
}
