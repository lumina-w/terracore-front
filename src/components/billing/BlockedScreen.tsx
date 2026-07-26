import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'

export function BlockedScreen() {
  const navigate = useNavigate()

  return (
    <div className="fixed inset-0 z-[400] flex items-center justify-center bg-background/95 backdrop-blur-sm">
      <div className="text-center max-w-[400px] px-6">
        <div className="w-16 h-16 rounded-full bg-destructive-50 flex items-center justify-center mx-auto mb-4">
          <Icon name="credit-card" size={28} className="text-destructive-900" />
        </div>
        <h2 className="text-xl font-bold text-foreground mb-2">
          Tu suscripción está pausada
        </h2>
        <p className="text-sm text-muted-foreground mb-6">
          Para continuar usando TerraCore, actualiza tu método de pago.
        </p>
        <Button
          variant="primary"
          size="lg"
          fullWidth
          onClick={() => navigate('/suscripcion')}
        >
          Ir a Billing
        </Button>
      </div>
    </div>
  )
}
