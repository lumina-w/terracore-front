import { useEffect, useState } from 'react'
import { Icon } from '@/components/ui/icon'
import { IconButton } from '@/components/ui/icon-button'
import { Tooltip } from '@/components/ui/info-tip'
import { DialogCard } from '@/components/molecules/dialog-card'
import { Button } from '@/components/ui/button'

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

let deferredPrompt: BeforeInstallPromptEvent | null = null
let installed = false

function notifyAvailability() {
  window.dispatchEvent(new Event('tc:install-availability-change'))
}

if (typeof window !== 'undefined') {
  // The browser can offer installation before an authenticated layout is mounted.
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredPrompt = event as BeforeInstallPromptEvent
    notifyAvailability()
  })
  window.addEventListener('appinstalled', () => {
    installed = true
    deferredPrompt = null
    notifyAvailability()
  })
}

function isInstalled() {
  return (
    installed ||
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

/** Shows the native PWA install action only while this browser can offer it. */
export function InstallAppButton() {
  const [installed, setInstalled] = useState(isInstalled)
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(() =>
    isInstalled() ? null : deferredPrompt,
  )
  const [helpOpen, setHelpOpen] = useState(false)

  useEffect(() => {
    const updatePrompt = () => {
      const nextInstalled = isInstalled()
      setInstalled(nextInstalled)
      setPromptEvent(nextInstalled ? null : deferredPrompt)
    }
    window.addEventListener('tc:install-availability-change', updatePrompt)
    return () => window.removeEventListener('tc:install-availability-change', updatePrompt)
  }, [])

  const install = async () => {
    if (!promptEvent) {
      setHelpOpen(true)
      return
    }
    await promptEvent.prompt()
    deferredPrompt = null
    setPromptEvent(null)
  }

  if (installed) return null

  const isAppleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent)

  return (
    <>
      <Tooltip tip="Descargar TerraCore" side="bottom" hoverOnly>
        <IconButton
          variant="ghost"
          size="lg"
          data-tour="install"
          aria-label="Descargar TerraCore"
          onClick={() => void install()}
        >
          <Icon name="download" size={18} strokeWidth={1.75} />
        </IconButton>
      </Tooltip>
      {helpOpen && (
        <DialogCard
          icon="download"
          title="Instalar TerraCore"
          description={
            isAppleMobile
              ? 'Abre Compartir en el navegador y selecciona Añadir a pantalla de inicio.'
              : 'Abre el menú del navegador y selecciona Instalar TerraCore.'
          }
          footer={<Button onClick={() => setHelpOpen(false)}>Entendido</Button>}
          onBackdropClick={() => setHelpOpen(false)}
          ariaLabel="Instalar TerraCore"
        />
      )}
    </>
  )
}
