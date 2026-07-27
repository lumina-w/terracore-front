import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icon } from '@/components/ui/icon'
import { cn } from '@/lib/utils'
import type { TenantStatus } from '@/hooks/useTenantStatus'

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
    return (
      <div className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-sm bg-red-600 text-white">
        <div className="flex items-center gap-2">
          <Icon name="clock" size={15} />
          <span>
            Tu trial ha expirado. Compra un plan para continuar usando TerraCore.
            Te recomendamos: <strong>PROFESIONAL</strong>
          </span>
        </div>
        <a
          href={PRECIOS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs font-semibold underline underline-offset-2 hover:no-underline shrink-0 cursor-pointer"
        >
          Ver planes →
        </a>
      </div>
    )
  }

  if (dismissed && (status.days_remaining ?? 0) > 7) return null

  const isUrgent = (status.days_remaining ?? 0) <= 7

  return (
    <div className={cn(
      'w-full flex items-center justify-between gap-3 px-4 py-2.5 text-sm',
      isUrgent
        ? 'bg-orange-500 text-white'
        : 'bg-primary-800 text-white/90'
    )}>
      <div className="flex items-center gap-2">
        <Icon name="clock" size={15} />
        <span>
          {isUrgent
            ? `Tu prueba gratuita vence en ${status.days_remaining} día${status.days_remaining !== 1 ? 's' : ''} — no pierdas el acceso a TerraCore.`
            : `Estás en tu prueba gratuita · Te quedan ${status.days_remaining} días con acceso completo a los módulos de tu plan.`
          }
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
