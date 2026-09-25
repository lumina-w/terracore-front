import { useState } from 'react'
import { X, FileDown, CheckCircle2 } from 'lucide-react'
import { requestExport } from '@/services/exportRequest'
import { Button } from '@/components/ui/button'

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
  const [error, setError] = useState<string | null>(null)

  async function handleRequest() {
    setBusy(true)
    setError(null)
    try {
      await requestExport(module, rowCount)
      setDone(true)
      setTimeout(onClose, 2200)
    } catch {
      setError('No se pudo enviar la solicitud. Intenta de nuevo.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[500] flex items-center justify-center p-4 bg-black/40"
      onClick={(e) => {
        if (!busy && e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="bg-card border border-border rounded-2xl shadow-2xl w-full max-w-sm
                      flex flex-col animate-in fade-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <div className="flex items-start gap-3 px-5 py-4 border-b border-border">
          <div
            className="w-9 h-9 rounded-xl bg-cyan-100 dark:bg-cyan-500/20 flex items-center
                          justify-center shrink-0"
          >
            <FileDown size={18} className="text-cyan-600 dark:text-cyan-400" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-foreground leading-snug">
              Solicitud de exportación
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {MODULE_LABEL[module] ?? module} · {rowCount} registros
            </p>
          </div>
          {!busy && (
            <button
              onClick={onClose}
              className="w-7 h-7 rounded-md flex items-center justify-center shrink-0
                         text-muted-foreground hover:bg-muted hover:text-foreground
                         transition-colors cursor-pointer"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="px-5 py-5">
          {done ? (
            <div className="flex flex-col items-center gap-3 py-3 text-center">
              <CheckCircle2 size={36} className="text-green-500" />
              <p className="text-sm font-semibold text-foreground">Solicitud enviada</p>
              <p className="text-xs text-muted-foreground leading-relaxed">
                El administrador recibirá una notificación para aprobar la exportación.
              </p>
            </div>
          ) : (
            <>
              <p className="text-sm text-foreground leading-relaxed mb-4">
                Como operador, necesitas aprobación del administrador para exportar datos. Se
                enviará una solicitud que el administrador podrá aprobar o rechazar.
              </p>
              {error && (
                <p className="text-xs text-destructive mb-3 bg-destructive/10 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}
              <div className="flex gap-2 justify-end">
                <Button variant="secondary" size="md" onClick={onClose} disabled={busy}>
                  Cancelar
                </Button>
                <Button variant="primary" size="md" onClick={handleRequest} loading={busy}>
                  Solicitar exportación
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
