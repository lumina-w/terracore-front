import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { fetchWithAuth } from '@/services/auth'

interface Props {
  onClose: () => void
  onSuccess: () => void
}

export function ActivateLicenseModal({ onClose, onSuccess }: Props) {
  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleActivate = async () => {
    setError(null)
    setLoading(true)
    try {
      const res = await fetchWithAuth('/api/v1/billing/activate/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ license_code: code.trim().toUpperCase() }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.detail || 'Código inválido.')
        return
      }
      onSuccess()
    } catch {
      setError('Error de conexión. Intentá de nuevo.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[400] flex items-center justify-center
                    bg-black/50 backdrop-blur-sm p-4"
    >
      <div className="bg-card rounded-xl shadow-xl w-full max-w-[420px] p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-foreground">Activar licencia</h2>
          <button
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <Icon name="x" size={18} />
          </button>
        </div>
        <p className="text-sm text-muted-foreground mb-4">
          Ingresá el código de licencia que recibiste después del pago.
        </p>
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="Ej. A1B2C3D4E5F6G7H8I9J0K1L2"
          className="w-full h-[42px] px-3 border border-border rounded-md
                     text-sm font-mono mb-3 focus:outline-none
                     focus:border-primary focus:ring-[3px] focus:ring-ring"
        />
        {error && <p className="text-xs text-destructive-700 mb-3">{error}</p>}
        <div className="flex gap-2.5 justify-end">
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            disabled={code.trim().length < 8 || loading}
            onClick={handleActivate}
          >
            {loading ? 'Verificando…' : 'Activar plan'}
          </Button>
        </div>
      </div>
    </div>
  )
}
