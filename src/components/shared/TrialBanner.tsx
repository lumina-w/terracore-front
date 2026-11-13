import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icon } from '@/components/ui/icon'
import { IconButton } from '@/components/ui/icon-button'
import { TextAction } from '@/components/ui/text-action'
import { cn } from '@/lib/utils'
import type { TenantStatus } from '@/hooks/useTenantStatus'
import { isTrialReadOnly } from '@/lib/trial'

const PRECIOS_URL = 'https://terracoreapp.co/#precios'
const LINK_CLASS =
  'inline-flex items-center gap-1.5 text-xs font-semibold underline-offset-2 hover:underline cursor-pointer'

interface Props {
  status: TenantStatus
  onActivate?: () => void
}

export function TrialBanner({ status }: Props) {
  const [dismissed, setDismissed] = useState(false)
  const navigate = useNavigate()

  if (!status.is_trial) return null

  if (status.trial_expired) {
    // A trial that ended without a plan leaves the account active but read-only:
    // the data is still there and the way out is a card (or a plan) from
    // Suscripción. The account that is not active cannot reach that screen, so
    // it keeps the plain message.
    const readOnly = isTrialReadOnly(status)
    return (
      <div className="flex w-full items-center justify-between gap-3 border-b border-destructive-300 bg-destructive-100 px-4 py-2.5 text-sm text-destructive-900">
        <div className="flex items-center gap-2">
          <Icon name="clock" size={15} />
          <span>
            {readOnly
              ? 'Tu periodo de prueba terminó y tu cuenta está en solo lectura: puedes consultar tus datos, pero no registrar cambios hasta que actives un plan.'
              : 'Tu periodo de prueba terminó. Compra un plan para continuar usando TerraCore.'}{' '}
            Te recomendamos: <strong>PROFESIONAL</strong>
          </span>
        </div>
        <div className="flex items-center gap-4 shrink-0">
          {readOnly && (
            <a href="/suscripcion" className={LINK_CLASS}>
              <Icon name="credit-card" size={14} />
              {status.has_payment_method ? 'Ver suscripción' : 'Agregar tarjeta'}
            </a>
          )}
          <a href={PRECIOS_URL} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
            <Icon name="external-link" size={14} />
            Ver planes
          </a>
        </div>
      </div>
    )
  }

  if (dismissed && (status.days_remaining ?? 0) > 7) return null

  const isUrgent = (status.days_remaining ?? 0) <= 7

  return (
    <div
      className={cn(
        'flex w-full items-center justify-between gap-3 border-b px-4 py-2.5 text-sm',
        isUrgent
          ? 'border-warning-300 bg-warning-100 text-warning-foreground'
          : 'border-primary-100 bg-primary-50 text-primary',
      )}
    >
      <div className="flex items-center gap-2">
        <Icon name="clock" size={15} />
        <span>
          {isUrgent
            ? `Tu prueba gratuita vence en ${status.days_remaining} día${status.days_remaining !== 1 ? 's' : ''}: no pierdas el acceso a TerraCore.`
            : `Estás en tu prueba gratuita · Te quedan ${status.days_remaining} días con acceso completo a los módulos de tu plan.`}
        </span>
      </div>
      <div className="flex items-center gap-3 shrink-0">
        <TextAction
          onClick={() => navigate('/suscripcion')}
          icon={<Icon name="sparkles" size={14} />}
          className="text-xs text-current hover:text-current hover:underline"
        >
          Mejorar plan
        </TextAction>
        {!isUrgent && (
          <IconButton
            variant="ghost"
            size="sm"
            onClick={() => setDismissed(true)}
            aria-label="Cerrar"
            className="text-current"
          >
            <Icon name="x" size={14} />
          </IconButton>
        )}
      </div>
    </div>
  )
}
