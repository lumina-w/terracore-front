import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icon } from '@/components/ui/icon'
import { cn } from '@/lib/utils'
import type { TenantStatus } from '@/hooks/useTenantStatus'
import { isTrialReadOnly } from '@/lib/trial'

const PRECIOS_URL = 'https://terracoreapp.co/#precios'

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
      <div className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-sm bg-red-600 text-white">
        <div className="flex items-center gap-2">
          <Icon name="clock" size={15} />
          <span>
            {readOnly
              ? 'Tu trial ha expirado y tu cuenta está en solo lectura: puedes consultar tus datos, pero no registrar cambios hasta que actives un plan.'
              : 'Tu trial ha expirado. Compra un plan para continuar usando TerraCore.'}{' '}
            Te recomendamos: <strong>PROFESIONAL</strong>
          </span>
        </div>
        <div className="flex items-center gap-4 shrink-0">
          {readOnly && (
            <a
              href="/suscripcion"
              className="text-xs font-semibold underline underline-offset-2 hover:no-underline cursor-pointer"
            >
              {status.has_payment_method ? 'Ver suscripción →' : 'Agregar tarjeta →'}
            </a>
          )}
          <a
            href={PRECIOS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-semibold underline underline-offset-2 hover:no-underline cursor-pointer"
          >
            Ver planes →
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
        'w-full flex items-center justify-between gap-3 px-4 py-2.5 text-sm',
        isUrgent ? 'bg-orange-500 text-white' : 'bg-primary-800 text-white/90',
      )}
    >
      <div className="flex items-center gap-2">
        <Icon name="clock" size={15} />
        <span>
          {isUrgent
            ? `Tu prueba gratuita vence en ${status.days_remaining} día${status.days_remaining !== 1 ? 's' : ''} — no pierdas el acceso a TerraCore.`
            : `Estás en tu prueba gratuita · Te quedan ${status.days_remaining} días con acceso completo a los módulos de tu plan.`}
        </span>
      </div>
      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={() => navigate('/suscripcion')}
          className="text-xs font-semibold underline underline-offset-2 hover:no-underline cursor-pointer transition-all"
        >
          Mejorar plan →
        </button>
        {!isUrgent && (
          <button
            onClick={() => setDismissed(true)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <Icon name="x" size={14} />
          </button>
        )}
      </div>
    </div>
  )
}
