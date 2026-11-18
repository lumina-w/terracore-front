import { useConnectionGuard } from '@/hooks/useConnectionGuard'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { CancelButton } from '@/components/ui/action-buttons'
import { Icon } from '@/components/ui/icon'
import { Input } from '@/components/ui/input'
import { DialogCard } from '@/components/molecules/dialog-card'
import { fetchWithAuth } from '@/services/auth'
import { toastAfterReload } from '@/lib/toast'

interface Props {
  onClose: () => void
  onSuccess: () => void
}

export function ActivateLicenseModal({ onClose, onSuccess }: Props) {
  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const { blockedOffline, modal: connectionModal } = useConnectionGuard()

  const handleActivate = async () => {
    // Redeeming a license is part of paying: it needs the server.
    if (blockedOffline()) return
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
      toastAfterReload('Licencia activada')
      onSuccess()
    } catch {
      setError('Error de conexión. Intenta de nuevo.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <DialogCard
      icon="ticket"
      tone="brand"
      title="Activar licencia"
      description="Ingresa el código de licencia que recibiste después del pago."
      footerEnd
      footer={
        <>
          <CancelButton onClick={onClose} />
          <Button
            variant="primary"
            iconLeft={<Icon name="check" size={16} />}
            disabled={code.trim().length < 8 || loading}
            onClick={handleActivate}
          >
            {loading ? 'Verificando…' : 'Activar plan'}
          </Button>
        </>
      }
    >
      <Input
        value={code}
        onChange={(e) => setCode(e.target.value.toUpperCase())}
        placeholder="Ej. A1B2C3D4E5F6G7H8I9J0K1L2"
        className="h-11 font-mono font-medium max-md:h-12 max-md:rounded-xl"
      />
      {error && <p className="text-xs text-destructive-900">{error}</p>}
      {connectionModal}
    </DialogCard>
  )
}
