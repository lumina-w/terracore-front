/**
 * Browser Web Push subscription helpers for the installed PWA / compatible browsers.
 */

export type SerializedPushSubscription = {
  endpoint: string
  keys: {
    p256dh: string
    auth: string
  }
}

export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  )
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const cleaned = base64String.trim().replace(/-/g, '+').replace(/_/g, '/')
  const padding = '='.repeat((4 - (cleaned.length % 4)) % 4)
  const raw = atob(cleaned + padding)
  const output = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) {
    output[i] = raw.charCodeAt(i)
  }
  return output
}

function bufferToBase64Url(buffer: ArrayBuffer | null): string {
  if (!buffer) return ''
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function resolveServiceWorkerRegistration(): Promise<ServiceWorkerRegistration> {
  if (typeof navigator.serviceWorker.getRegistration === 'function') {
    const existing = await navigator.serviceWorker.getRegistration()
    if (existing) return existing
  }
  if (typeof navigator.serviceWorker.register === 'function') {
    await navigator.serviceWorker.register('/sw-push.js')
  }
  return navigator.serviceWorker.ready
}

export async function subscribeBrowserPush(
  vapidPublicKey: string,
): Promise<SerializedPushSubscription> {
  if (!isWebPushSupported()) {
    throw new Error('Este navegador no admite notificaciones push del dispositivo.')
  }
  if (!vapidPublicKey) {
    throw new Error('Los avisos del dispositivo aún no están configurados en el servidor.')
  }
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') {
    throw new Error(
      'Debes permitir las notificaciones en tu navegador o dispositivo para activarlas.',
    )
  }
  const registration = await resolveServiceWorkerRegistration()
  let sub = await registration.pushManager.getSubscription()
  if (!sub) {
    sub = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
    })
  }
  const json = typeof sub.toJSON === 'function' ? sub.toJSON() : null
  const p256dh = json?.keys?.p256dh || bufferToBase64Url(sub.getKey?.('p256dh') ?? null)
  const auth = json?.keys?.auth || bufferToBase64Url(sub.getKey?.('auth') ?? null)
  return {
    endpoint: sub.endpoint,
    keys: { p256dh, auth },
  }
}

export async function unsubscribeBrowserPush(): Promise<string> {
  if (!isWebPushSupported()) return ''
  try {
    const existing =
      typeof navigator.serviceWorker.getRegistration === 'function'
        ? await navigator.serviceWorker.getRegistration()
        : await navigator.serviceWorker.ready
    if (!existing) return ''
    const sub = await existing.pushManager.getSubscription()
    if (!sub) return ''
    const endpoint = sub.endpoint
    await sub.unsubscribe()
    return endpoint
  } catch {
    return ''
  }
}
