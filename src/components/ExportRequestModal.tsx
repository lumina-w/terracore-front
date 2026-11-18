import { useState } from 'react'
import { ModalFrame } from '@/components/molecules/modal-frame'
import { Notice } from '@/components/molecules/notice'
import { Check, FileDown, CheckCircle2, Send } from 'lucide-react'
import { requestExport } from '@/services/exportRequest'
import { Button } from '@/components/ui/button'
import { CancelButton } from '@/components/ui/action-buttons'
import { useToast } from '@/hooks/useToast'

// One entry per module `backend/exports/views.py` accepts in `_VALID_MODULES`.
const MODULE_LABEL: Record<string, string> = {
  animales: 'Animales',
  cultivos: 'Cultivos',
  insumos: 'Insumos',
  herramientas: 'Herramientas',
  produccion: 'Producción',
  salud: 'Salud animal',
}

interface Props {
  module: string
  rowCount: number
  onClose: () => void
}

export function ExportRequestModal({ module, rowCount, onClose }: Props) {
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [queued, setQueued] = useState(false)
  const showToast = useToast()
  const [error, setError] = useState<string | null>(null)

  async function handleRequest() {
    setBusy(true)
    setError(null)
    try {
      const result = await requestExport(module, rowCount)
      setQueued(result.queued)
      setDone(true)
      showToast(
        result.queued
          ? `Solicitud de exportación (${rowCount} registros) guardada sin conexión`
          : `Solicitud de exportación de ${rowCount} registros enviada al administrador`,
      )
      setTimeout(onClose, 2200)
    } catch {
      setError('No se pudo enviar la solicitud. Intenta de nuevo.')
      showToast('No se pudo enviar la solicitud de exportación', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ModalFrame
      icon={<FileDown size={20} />}
      iconTone="info"
      title="Solicitud de exportación"
      subtitle={`${MODULE_LABEL[module] ?? module} · ${rowCount} registros`}
      onClose={onClose}
      dismissible={!busy}
      mobile="dialog"
      size="sm"
      className="z-[500]"
      footer={
        done ? (
          <Button variant="primary" iconLeft={<Check size={16} />} onClick={onClose}>
            Entendido
          </Button>
        ) : (
          <>
            <CancelButton size="md" onClick={onClose} disabled={busy} />
            <Button
              variant="primary"
              size="md"
              iconLeft={<Send size={16} />}
              onClick={handleRequest}
              loading={busy}
            >
              Solicitar exportación
            </Button>
          </>
        )
      }
    >
      {done ? (
        <div className="flex flex-col items-center gap-2.5 py-2 text-center">
          <CheckCircle2 size={36} className="text-success" />
          <p className="text-md font-semibold text-foreground">
            {queued ? 'Solicitud guardada' : 'Solicitud enviada'}
          </p>
          <p className="text-xs leading-normal text-muted-foreground">
            {queued
              ? 'Guardamos tu solicitud. Se enviará al administrador cuando vuelva la conexión.'
              : 'El administrador recibirá una notificación para aprobar la exportación.'}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-md leading-normal text-foreground">
            Necesitas aprobación de un administrador para exportar estos datos. Se enviará una
            solicitud que un administrador podrá aprobar o rechazar.
          </p>
          {error && (
            <Notice tone="error" role="alert">
              {error}
            </Notice>
          )}
        </div>
      )}
    </ModalFrame>
  )
}
