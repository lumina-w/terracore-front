/**
 * The app's single toast channel. Any module calls `toast(text, kind)`; the
 * `Toaster` (mounted on its own root in `document.body`, see `ensureToaster`)
 * shows it in the top right corner above every modal.
 *
 * It lives outside React context on purpose: a page rendered on its own (tests,
 * a modal opened from anywhere) can toast without a provider around it.
 */

export type ToastKind = 'ok' | 'error'

export type ToastItem = { id: number; text: string; kind: ToastKind }

export const TOAST_MS = 3500
const MAX_VISIBLE = 3

let items: ToastItem[] = []
let nextId = 1
const timers = new Map<number, ReturnType<typeof setTimeout>>()
const listeners = new Set<() => void>()
let mount: (() => void) | null = null

function emit() {
  for (const l of listeners) l()
}

export function dismissToast(id: number) {
  const t = timers.get(id)
  if (t) clearTimeout(t)
  timers.delete(id)
  const before = items.length
  items = items.filter((i) => i.id !== id)
  if (items.length !== before) emit()
}

export function toast(text: string, kind: ToastKind = 'ok') {
  if (!text) return
  mount?.()
  // The same message twice in a row (a double click, a retry) restarts its
  // timer instead of stacking a copy.
  const same = items.find((i) => i.text === text && i.kind === kind)
  if (same) dismissToast(same.id)
  const item: ToastItem = { id: nextId++, text, kind }
  items = [...items, item].slice(-MAX_VISIBLE)
  for (const id of timers.keys()) if (!items.some((i) => i.id === id)) dismissToast(id)
  timers.set(
    item.id,
    setTimeout(() => dismissToast(item.id), TOAST_MS),
  )
  emit()
}

export function clearToasts() {
  for (const t of timers.values()) clearTimeout(t)
  timers.clear()
  items = []
  emit()
}

export function getToasts(): ToastItem[] {
  return items
}

export function subscribeToasts(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Registered by `Toaster.tsx` so this module does not import React. */
export function registerToasterMount(fn: () => void) {
  mount = fn
}

const AFTER_RELOAD_KEY = 'tc_toast_after_reload'

/** For an action that ends in `window.location.reload()`: the toast shows once the app is back. */
export function toastAfterReload(text: string, kind: ToastKind = 'ok') {
  try {
    sessionStorage.setItem(AFTER_RELOAD_KEY, JSON.stringify({ text, kind }))
  } catch {
    // Without storage the message is lost with the reload, nothing else breaks.
  }
}

export function flushToastAfterReload() {
  try {
    const raw = sessionStorage.getItem(AFTER_RELOAD_KEY)
    if (!raw) return
    sessionStorage.removeItem(AFTER_RELOAD_KEY)
    const { text, kind } = JSON.parse(raw) as { text: string; kind: ToastKind }
    toast(text, kind)
  } catch {
    // A corrupt entry is dropped.
  }
}
