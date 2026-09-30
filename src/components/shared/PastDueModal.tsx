import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { DialogCard } from '@/components/molecules/dialog-card'

interface Props {
  onClose: () => void
}

export function PastDueModal({ onClose }: Props) {
  const navigate = useNavigate()

  return (
    <DialogCard
      icon="credit-card"
      tone="danger"
      title="Acceso de solo lectura"
      description="Tu último cobro falló. Actualiza tu método de pago para volver a crear, editar y eliminar registros."
      onBackdropClick={onClose}
      footer={
        <>
          <Button
            variant="primary"
            iconLeft={<Icon name="credit-card" size={16} />}
            className="cursor-pointer"
            onClick={() => {
              onClose()
              navigate('/suscripcion')
            }}
          >
            Actualizar pago
          </Button>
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
    />
  )
}
