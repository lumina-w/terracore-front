import { Notice } from '@/components/molecules/notice'
import { Icon } from '@/components/ui/icon'
import type { FinanceSource } from './localFinance'

/**
 * Says where the figures on screen come from when they are not the server's:
 * computed here from the data on this device (offline), or the last answer the
 * server gave. Renders nothing for a figure the server just computed.
 */
export function LocalFigureNotice({
  source,
  hasPending,
}: {
  source: FinanceSource
  hasPending: boolean
}) {
  if (source === 'server') return null
  const text =
    source === 'local'
      ? `Sin conexión: estas cifras se calculan en este dispositivo con tus datos locales${hasPending ? ' e incluyen cambios sin sincronizar' : ''}. Se recalculan al sincronizar.`
      : `Sin conexión: se muestra el último cálculo guardado${hasPending ? ' (no incluye los cambios sin sincronizar)' : ''}. Se recalcula al sincronizar.`
  return (
    <Notice tone="warning" icon={<Icon name="cloud-off" size={16} className="shrink-0" />}>
      {text}
    </Notice>
  )
}
