import { useCallback, useState } from 'react'
import {
  DeleteConfirmModal,
  type DeleteConfirmProps,
} from '@/components/molecules/delete-confirm-modal'

type DeleteRequest = Pick<
  DeleteConfirmProps,
  'title' | 'question' | 'guidance' | 'confirmLabel' | 'children'
> & {
  /** Runs the delete. A throw keeps the modal open with the error. */
  onConfirm: () => unknown
}

/**
 * Asks before deleting, for a delete triggered from a row or list item that has
 * no modal of its own: `ask({...})` opens the confirmation and `modal` renders it.
 * Nothing is ever deleted on a single click.
 */
export function useDeleteConfirm() {
  const [request, setRequest] = useState<DeleteRequest | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const ask = useCallback((next: DeleteRequest) => {
    setError(null)
    setRequest(next)
  }, [])

  const confirm = async () => {
    if (!request) return
    setBusy(true)
    setError(null)
    try {
      await request.onConfirm()
      setRequest(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const modal = request ? (
    <DeleteConfirmModal
      {...request}
      busy={busy}
      error={error}
      onCancel={() => setRequest(null)}
      onConfirm={() => void confirm()}
    />
  ) : null

  return { ask, modal }
}
