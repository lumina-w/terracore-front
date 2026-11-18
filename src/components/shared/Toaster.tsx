import { useSyncExternalStore } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { Icon } from '@/components/ui/icon'
import { cn } from '@/lib/utils'
import {
  dismissToast,
  flushToastAfterReload,
  getToasts,
  registerToasterMount,
  subscribeToasts,
} from '@/lib/toast'

/**
 * Above every modal (`dialog-card` and `ExportRequestModal` go up to 500) and
 * below only the full-screen database loader (9999).
 */
const TOASTER_Z = 'z-[1000]'

export function Toaster() {
  const items = useSyncExternalStore(subscribeToasts, getToasts, getToasts)
  if (items.length === 0) return null
  return (
    <div
      className={cn(
        'pointer-events-none fixed right-4 top-4 sm:right-6 sm:top-6 flex w-[min(24rem,calc(100vw-2rem))] flex-col items-end gap-2',
        TOASTER_Z,
      )}
    >
      {items.map((t) => (
        <div
          key={t.id}
          role={t.kind === 'error' ? 'alert' : 'status'}
          className={cn(
            'pointer-events-auto flex items-start gap-2.5 rounded-lg px-4 py-3 text-sm font-medium text-white shadow-lg animate-tc-fade-up',
            t.kind === 'error' ? 'bg-destructive-900' : 'bg-primary-800',
          )}
          onClick={() => dismissToast(t.id)}
        >
          <Icon
            name={t.kind === 'error' ? 'triangle-alert' : 'check'}
            size={16}
            className="mt-0.5 shrink-0"
          />
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  )
}

let host: HTMLElement | null = null
let root: Root | null = null

/**
 * Mounts the Toaster on its own React root the first time something toasts, so
 * it sits at the end of `document.body`, outside every modal's stacking context,
 * and works without a provider. Re-mounts if the host was removed (tests reset
 * the body).
 */
function ensureToaster() {
  if (typeof document === 'undefined') return
  if (host?.isConnected && root) return
  root?.unmount()
  host = document.createElement('div')
  host.setAttribute('data-tc-toaster', '')
  document.body.appendChild(host)
  root = createRoot(host)
  flushSync(() => root!.render(<Toaster />))
}

registerToasterMount(ensureToaster)
flushToastAfterReload()
