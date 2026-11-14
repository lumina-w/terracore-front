// Importing the Toaster registers its lazy mount with the toast store.
import '@/components/shared/Toaster'
import { toast, type ToastKind } from '@/lib/toast'

/** The app's one toast: top right, above every modal. Same signature as the old per-page `showToast`. */
export function useToast(): (text: string, kind?: ToastKind) => void {
  return toast
}
