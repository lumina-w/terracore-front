import { useCallback, useState, type ReactNode } from 'react'
import { NeedsConnectionModal } from '@/components/shared/NeedsConnectionModal'

/**
 * `requireConnection(action)` runs `action` with a connection and opens the
 * notice without one. Render `modal` once in the component.
 *
 *   const { requireConnection, modal } = useConnectionGuard()
 *   <Button onClick={requireConnection(() => setShowCardModal(true))} />
 *   {modal}
 */
export function useConnectionGuard(notice?: { title: string; description: string }): {
  requireConnection: (action: () => void) => () => void
  /** True (and the notice opens) when there is no connection. */
  blockedOffline: () => boolean
  modal: ReactNode
} {
  const [open, setOpen] = useState(false)

  const blockedOffline = useCallback(() => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setOpen(true)
      return true
    }
    return false
  }, [])

  const requireConnection = useCallback(
    (action: () => void) => () => {
      if (!blockedOffline()) action()
    },
    [blockedOffline],
  )

  return {
    requireConnection,
    blockedOffline,
    modal: open ? (
      <NeedsConnectionModal
        onClose={() => setOpen(false)}
        title={notice?.title}
        description={notice?.description}
      />
    ) : null,
  }
}
