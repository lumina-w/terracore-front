import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { getPlanDetails } from '@/lib/planRecommendation'

const PRECIOS_URL = 'https://terracoreapp.co/#precios'

interface Props {
  plan?: string
  onClose: () => void
}

export function TrialBlockModal({ plan = 'PROFESIONAL', onClose }: Props) {
  const details = getPlanDetails(plan)

  return (
    <div
      className="fixed inset-0 z-[400] flex items-center justify-center bg-black/50 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-card rounded-xl shadow-2xl border border-border max-w-[380px] w-full mx-4 p-6"
        onClick={e => e.stopPropagation()}
      >
        <div className="w-12 h-12 rounded-full bg-orange-100 flex items-center justify-center mb-4">
          <Icon name="lock" size={22} className="text-orange-500" />
        </div>
        <h2 className="text-lg font-bold text-foreground mb-1">Plan requerido</h2>
        <p className="text-sm text-muted-foreground mb-4">
          Esta acción requiere un plan activo. Compra un plan para continuar.
        </p>
        <div className="bg-muted/60 rounded-lg px-4 py-3 mb-5">
          <p className="text-xs text-muted-foreground mb-1.5">Según tu uso, te recomendamos:</p>
          <div className="flex items-center gap-2.5">
            <Icon name="bar-chart-2" size={18} strokeWidth={1.75} className="text-orange-500" />
            <div>
              <p className="text-sm font-bold text-foreground">{plan}</p>
              <p className="text-xs text-muted-foreground">{details.sedes} · {details.usuarios}</p>
            </div>
          </div>
        </div>
        <div className="flex gap-3">
          <a
            href={PRECIOS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1"
          >
            <Button variant="primary" className="w-full cursor-pointer">
              Ver planes
            </Button>
          </a>
          <Button variant="secondary" onClick={onClose} className="flex-1 cursor-pointer">
            Cerrar
          </Button>
        </div>
      </div>
    </div>
  )
}
