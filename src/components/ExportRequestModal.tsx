import { useState } from 'react'
import { ModalLayer } from '@/components/molecules/modal-layer'
import { Check, FileDown, CheckCircle2, Send } from 'lucide-react'
import { requestExport } from '@/services/exportRequest'
import { Button } from '@/components/ui/button'
import { CancelButton } from '@/components/ui/action-buttons'
import { useToast } from '@/hooks/useToast'
import { useEscapeToClose } from '@/hooks/useEscapeToClose'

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
  useEscapeToClose(busy ? undefined : onClose)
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
    <ModalLayer
      className="z-[500] bg-black/50 backdrop-blur-sm p-4"
      onBackdropClick={() => {
        if (!busy) onClose()
      }}
    >
      <div className="flex w-full max-w-[400px] flex-col gap-3.5 rounded-2xl border border-border bg-card p-6 shadow-xl">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-cyan-100 text-cyan-600">
            <FileDown size={18} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="text-base font-bold leading-snug text-foreground">
              Solicitud de exportación
            </p>
            <p className="text-xs text-muted-foreground">
              {MODULE_LABEL[module] ?? module} · {rowCount} registros
            </p>
          </div>
        </div>

        {done ? (
          <>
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
            <Button variant="primary" iconLeft={<Check size={16} />} onClick={onClose}>
              Entendido
            </Button>
          </>
        ) : (
          <>
            <p className="text-md leading-normal text-foreground">
              Necesitas aprobación de un administrador para exportar estos datos. Se enviará una
              solicitud que un administrador podrá aprobar o rechazar.
            </p>
            {error && (
              <p className="rounded-lg bg-destructive-100 px-3 py-2 text-xs text-destructive-900">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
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
            </div>
          </>
        )}
      </div>
    </ModalLayer>
  )
}
