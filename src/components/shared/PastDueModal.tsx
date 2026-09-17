import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'

interface Props {
  onClose: () => void
}

export function PastDueModal({ onClose }: Props) {
  const navigate = useNavigate()

  return (
    <div
      className="fixed inset-0 z-[400] flex items-center justify-center bg-black/50 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-card rounded-xl shadow-2xl border border-border max-w-[380px] w-full mx-4 p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-12 h-12 rounded-full bg-red-100 flex items-center justify-center mb-4">
          <Icon name="credit-card" size={22} className="text-red-500" />
        </div>
        <h2 className="text-lg font-bold text-foreground mb-1">Acceso de solo lectura</h2>
        <p className="text-sm text-muted-foreground mb-5">
          Tu último cobro falló. Actualiza tu método de pago para volver a crear, editar y eliminar
          registros.
        </p>
        <div className="flex gap-3">
          <Button
            variant="primary"
            className="flex-1 cursor-pointer"
            onClick={() => {
              onClose()
              navigate('/suscripcion')
            }}
          >
            Actualizar pago
          </Button>
          <Button variant="secondary" onClick={onClose} className="flex-1 cursor-pointer">
            Cerrar
          </Button>
        </div>
      </div>
    </div>
  )
}
