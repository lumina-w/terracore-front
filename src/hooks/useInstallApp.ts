import { useEffect, useState } from 'react'

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

let deferredPrompt: BeforeInstallPromptEvent | null = null
let installedHere = false

function notifyAvailability() {
  window.dispatchEvent(new Event('tc:install-availability-change'))
}

if (typeof window !== 'undefined') {
  // The browser can offer installation before the profile is ever opened.
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredPrompt = event as BeforeInstallPromptEvent
    notifyAvailability()
  })
  window.addEventListener('appinstalled', () => {
    installedHere = true
    deferredPrompt = null
    notifyAvailability()
  })
}

function isInstalled() {
  return (
    installedHere ||
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

/**
 * PWA install state. `install()` opens the native prompt when the browser offered one,
 * and otherwise returns `false` so the caller can explain how to install by hand.
 */
export function useInstallApp() {
  const [installed, setInstalled] = useState(isInstalled)

  useEffect(() => {
    const update = () => setInstalled(isInstalled())
    window.addEventListener('tc:install-availability-change', update)
    return () => window.removeEventListener('tc:install-availability-change', update)
  }, [])

  const install = async (): Promise<boolean> => {
    const prompt = deferredPrompt
    if (!prompt) return false
    deferredPrompt = null
    await prompt.prompt()
    return true
  }

  return { installed, install }
}
