import { FileDown } from 'lucide-react'
import { ModalFrame } from '@/components/molecules/modal-frame'
import { CancelButton } from '@/components/ui/action-buttons'
import { Button } from '@/components/ui/button'

const MODULE_LABEL: Record<string, string> = {
  animales: 'Animales',
  cultivos: 'Cultivos',
  insumos: 'Insumos',
  herramientas: 'Herramientas',
  produccion: 'Lotes de producción',
  salud: 'Historial de salud animal',
}

type Props = {
  module: string
  rowCount: number
  busy?: boolean
  onClose: () => void
  onConfirm: () => void
}

export function ExportConfirmModal({ module, rowCount, busy = false, onClose, onConfirm }: Props) {
  const label = MODULE_LABEL[module] ?? module
  const records = rowCount === 1 ? 'registro' : 'registros'

  return (
    <ModalFrame
      icon={<FileDown size={20} />}
      iconTone="info"
      title="Confirmar exportación"
      subtitle={`${label} · ${rowCount} ${records}`}
      onClose={onClose}
      dismissible={!busy}
      mobile="dialog"
      size="sm"
      className="z-[500]"
      footer={
        <>
          <CancelButton size="md" onClick={onClose} disabled={busy} />
          <Button
            variant="primary"
            size="md"
            iconLeft={<FileDown size={16} />}
            onClick={onConfirm}
            loading={busy}
          >
            Exportar CSV
          </Button>
        </>
      }
    >
      <p className="m-0 text-md leading-normal text-foreground">
        Se exportarán los {rowCount} {records} que se muestran actualmente en {label.toLowerCase()}.
      </p>
    </ModalFrame>
  )
}
