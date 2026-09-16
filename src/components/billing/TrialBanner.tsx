import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icon } from '@/components/ui/icon'
import { cn } from '@/lib/utils'

interface Props {
  daysRemaining: number
}

export function BillingTrialBanner({ daysRemaining }: Props) {
  const [dismissed, setDismissed] = useState(false)
  const navigate = useNavigate()

  if (dismissed) return null

  const isRed = daysRemaining <= 3

  return (
    <div
      className={cn(
        'w-full flex items-center justify-between gap-3 px-4 py-2.5 text-sm',
        isRed ? 'bg-red-600 text-white' : 'bg-amber-500 text-white',
      )}
    >
      <div className="flex items-center gap-2">
        <Icon name="clock" size={15} />
        <span>
          Tu prueba gratuita vence en{' '}
          <strong>
            {daysRemaining} día{daysRemaining !== 1 ? 's' : ''}
          </strong>
          . Agrega tu método de pago para continuar sin interrupciones.
        </span>
      </div>
      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={() => navigate('/suscripcion')}
          className="text-xs font-semibold underline underline-offset-2 hover:no-underline cursor-pointer transition-all"
        >
          Agregar tarjeta →
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="opacity-70 hover:opacity-100 cursor-pointer"
          aria-label="Cerrar"
        >
          <Icon name="x" size={14} />
        </button>
      </div>
    </div>
  )
}
