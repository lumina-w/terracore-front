import { useEffect, useState } from 'react'
import { ListSkeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { SectionCard } from '@/components/molecules/section-card'
import { getPayments, type PaymentsPage } from '@/features/billing/billingService'
import { PaymentRow } from '@/features/billing/billing-page'

/**
 * `GET billing/payments/` returns the tenant's full history, paginated
 * (`PageNumberPagination`, 20/page, backend-fixed): `billing/status/` only
 * ever carries the 3 most recent, so this fetches its own page instead of
 * reading `status.recent_payments`.
 */
export function PaymentHistorySection() {
  const [page, setPage] = useState(1)
  const [data, setData] = useState<PaymentsPage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    getPayments(page)
      .then((res) => {
        if (!cancelled) setData(res)
      })
      .catch((e) => {
        if (!cancelled)
          setError(e instanceof Error ? e.message : 'No se pudo cargar el historial de pagos.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [page])

  return (
    <SectionCard title="Historial de pagos">
      <div className="px-5 py-3">
        {loading && <ListSkeleton rows={3} label="Cargando pagos…" />}
        {error && <p className="text-sm text-destructive-900">{error}</p>}

        {!loading && !error && data && (
          <>
            {data.results.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aún no hay pagos registrados.</p>
            ) : (
              <div>
                {data.results.map((p) => (
                  <PaymentRow key={p.id} payment={p} />
                ))}
              </div>
            )}

            {(data.previous !== null || data.next !== null) && (
              <div className="flex items-center justify-between mt-4 pt-3 border-t border-border">
                <Button
                  variant="secondary"
                  size="sm"
                  iconLeft={<Icon name="chevron-left" size={14} />}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={!data.previous}
                >
                  Anterior
                </Button>
                <span className="text-xs text-muted-foreground">Página {page}</span>
                <Button
                  variant="secondary"
                  size="sm"
                  iconRight={<Icon name="chevron-right" size={14} />}
                  onClick={() => setPage((p) => p + 1)}
                  disabled={!data.next}
                >
                  Siguiente
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </SectionCard>
  )
}
