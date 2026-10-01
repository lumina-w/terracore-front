import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icon } from '@/components/ui/icon'
import { IconButton } from '@/components/ui/icon-button'
import { TextAction } from '@/components/ui/text-action'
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
        'flex w-full items-center justify-between gap-3 border-b px-4 py-2.5 text-sm',
        isRed
          ? 'border-destructive-300 bg-destructive-100 text-destructive-900'
          : 'border-warning-300 bg-warning-100 text-warning-foreground',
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
        <TextAction
          onClick={() => navigate('/suscripcion')}
          icon={<Icon name="credit-card" size={14} />}
          className="text-xs text-current hover:text-current hover:underline"
        >
          Agregar tarjeta
        </TextAction>
        <IconButton
          variant="ghost"
          size="sm"
          onClick={() => setDismissed(true)}
          aria-label="Cerrar"
          className="text-current"
        >
          <Icon name="x" size={14} />
        </IconButton>
      </div>
    </div>
  )
}
