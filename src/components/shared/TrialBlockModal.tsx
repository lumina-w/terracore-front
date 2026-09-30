import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { DialogCard } from '@/components/molecules/dialog-card'
import { getPlanDetails } from '@/lib/planRecommendation'

const PRECIOS_URL = 'https://terracoreapp.co/#precios'

interface Props {
  plan?: string
  onClose: () => void
}

export function TrialBlockModal({ plan = 'PROFESIONAL', onClose }: Props) {
  const details = getPlanDetails(plan)

  return (
    <DialogCard
      icon="lock"
      tone="orange"
      title="Plan requerido"
      description="Esta acción requiere un plan activo. Compra un plan para continuar."
      onBackdropClick={onClose}
      footer={
        <>
          <a href={PRECIOS_URL} target="_blank" rel="noopener noreferrer">
            <Button
              variant="primary"
              fullWidth
              iconLeft={<Icon name="sparkles" size={16} />}
              className="cursor-pointer"
            >
              Ver planes
            </Button>
          </a>
          <Button
            variant="secondary"
            iconLeft={<Icon name="x" size={16} />}
            onClick={onClose}
            className="cursor-pointer"
          >
            Cerrar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2 rounded-xl bg-muted px-3.5 py-3">
        <p className="text-xs text-muted-foreground">Según tu uso, te recomendamos:</p>
        <div className="flex items-center gap-2.5">
          <Icon name="bar-chart-2" size={18} strokeWidth={1.75} className="text-orange-600" />
          <div className="flex flex-col gap-0.5">
            <p className="text-md font-bold text-foreground">{plan}</p>
            <p className="text-xs text-muted-foreground">
              {details.sedes} · {details.usuarios}
            </p>
          </div>
        </div>
      </div>
    </DialogCard>
  )
}
