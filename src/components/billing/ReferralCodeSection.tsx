import { useState } from 'react'
import { SaveButton } from '@/components/ui/action-buttons'
import { InfoTip } from '@/components/ui/info-tip'
import { Input } from '@/components/ui/input'
import { Notice } from '@/components/molecules/notice'
import { SectionCard } from '@/components/molecules/section-card'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { useRole } from '@/hooks/useRole'
import { saveReferralCode } from '@/features/billing/billingService'
import type { BillingStatus } from '@/hooks/useBilling'

interface Props {
  status: BillingStatus
  /** Refetches the billing status after the code is saved. */
  onChange: () => void
}

/**
 * The code names the seller who brought the customer, so the seller gets paid
 * when the customer pays. It is asked once, at signup: here it is only shown,
 * or, for someone who signed up without one, set a single time before the
 * first approved payment (`referral_editable`). Setting it is admin-only on the
 * backend, so a non-admin never gets the form.
 */
export function ReferralCodeSection({ status, onChange }: Props) {
  const { isAdmin } = useRole()
  const online = useOnlineStatus()
  const [code, setCode] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [savedCode, setSavedCode] = useState<string | null>(null)

  const current = status.referral_code || savedCode
  const editable = status.referral_editable === true && isAdmin

  if (!current && !editable) return null

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving || !code.trim()) return
    setError(null)
    setSaving(true)
    try {
      const res = await saveReferralCode(code)
      setSavedCode(res.referral_code)
      onChange()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el código de referido.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <SectionCard title="Código de referido">
      <div className="flex flex-col gap-3 p-5">
        {current ? (
          <>
            <div className="flex items-center gap-1.5">
              <p className="text-sm text-muted-foreground">
                Código de referido: <span className="font-semibold text-foreground">{current}</span>
              </p>
              <InfoTip label="Código de referido">
                El código de referido se registra una sola vez: ya quedó guardado y no se puede
                cambiar ni reemplazar por otro.
              </InfoTip>
            </div>
            {savedCode && (
              <div role="status">
                <Notice tone="success">Código de referido guardado.</Notice>
              </div>
            )}
          </>
        ) : (
          <form onSubmit={handleSave} className="flex flex-col gap-2.5">
            <label htmlFor="referral-code" className="text-sm font-medium text-foreground">
              ¿Te recomendó alguien? Código de referido
            </label>
            <div className="flex flex-wrap items-start gap-2">
              <div className="min-w-[180px] flex-1">
                <Input
                  id="referral-code"
                  type="text"
                  placeholder="Opcional. Ej: DANI"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  disabled={saving}
                  invalid={Boolean(error)}
                />
              </div>
              <SaveButton type="submit" loading={saving} disabled={saving || !code.trim()} />
            </div>
            <p className="text-xs text-muted-foreground">
              Solo puedes guardarlo una vez y antes de tu primer pago.
            </p>
            {!online && (
              <Notice tone="info">
                Sin conexión: guardamos tu código en este dispositivo y lo enviamos cuando vuelva la
                conexión.
              </Notice>
            )}
            {error && (
              <p role="alert" className="text-xs text-destructive-900">
                {error}
              </p>
            )}
          </form>
        )}
      </div>
    </SectionCard>
  )
}
