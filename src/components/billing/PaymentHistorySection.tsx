import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { getPayments, type PaymentsPage } from '@/features/billing/billingService'
import { PaymentRow } from '@/features/billing/billing-page'

/**
 * `GET billing/payments/` returns the tenant's full history, paginated
 * (`PageNumberPagination`, 20/page, backend-fixed) — `billing/status/` only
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
    <section className="bg-card border border-border rounded-xl p-5">
      <h2 className="text-sm font-semibold text-foreground mb-3">Historial de pagos</h2>

      {loading && <p className="text-sm text-muted-foreground">Cargando…</p>}
      {error && <p className="text-sm text-destructive-700">{error}</p>}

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
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={!data.previous}
              >
                Anterior
              </Button>
              <span className="text-xs text-muted-foreground">Página {page}</span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setPage((p) => p + 1)}
                disabled={!data.next}
              >
                Siguiente
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
