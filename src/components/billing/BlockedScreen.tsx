import { useNavigate } from 'react-router-dom'
import { ModalLayer } from '@/components/molecules/modal-layer'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'

export function BlockedScreen() {
  const navigate = useNavigate()

  return (
    <ModalLayer className="z-[400] overflow-y-auto bg-background/95 backdrop-blur-sm md:p-4">
      <div className="w-full max-w-[420px] bg-white p-6 text-center max-md:min-h-full max-md:max-w-none max-md:px-6 max-md:pt-16 md:rounded-[20px] md:border md:border-border md:p-8 md:shadow-[0_12px_32px_rgba(13,42,31,0.08)]">
        <img src="/logo.png" alt="TerraCore" className="mx-auto mb-3.5 size-11" />
        <Badge tone="error" dot={false} className="mb-3.5">
          <Icon name="credit-card" size={14} />
          Pago pendiente
        </Badge>
        <h2 className="text-[22px] font-bold tracking-[-0.02em] text-foreground mb-1.5">
          Tu suscripción está pausada
        </h2>
        <p className="text-md text-muted-foreground mb-5">
          Para continuar usando TerraCore, actualiza tu método de pago.
        </p>
        <Button
          variant="primary"
          size="lg"
          fullWidth
          className="h-12 rounded-xl text-base"
          iconLeft={<Icon name="credit-card" size={16} />}
          onClick={() => navigate('/suscripcion')}
        >
          Actualizar tarjeta
        </Button>
      </div>
    </ModalLayer>
  )
}
