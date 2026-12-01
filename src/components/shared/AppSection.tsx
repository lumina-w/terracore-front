import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { DialogCard } from '@/components/molecules/dialog-card'
import { ListRow } from '@/components/molecules/list-row'
import { useInstallApp } from '@/hooks/useInstallApp'

export const APP_VERSION_LABEL = `${__APP_VERSION__} · MVP`

/** Profile block with the PWA install action and the running version. */
export function AppSection() {
  const { installed, install } = useInstallApp()
  const [helpOpen, setHelpOpen] = useState(false)
  const isAppleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent)

  return (
    <section aria-labelledby="app-section-title" className="mt-6 border-t border-border pt-5">
      <h3
        id="app-section-title"
        className="m-0 mb-2 text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground"
      >
        App
      </h3>
      <div className="overflow-hidden rounded-xl border border-border [&>*:last-child]:border-b-0">
        <ListRow
          icon={<Icon name="smartphone" size={16} />}
          iconTone="neutral"
          title="Instalar TerraCore"
          meta="Acceso desde tu pantalla de inicio y uso sin conexión"
          trailing={
            <Button
              size="sm"
              disabled={installed}
              onClick={async () => {
                if (!(await install())) setHelpOpen(true)
              }}
            >
              {installed ? 'Instalada' : 'Instalar'}
            </Button>
          }
        />
        <ListRow
          title="Versión"
          trailing={<span className="text-sm text-muted-foreground">{APP_VERSION_LABEL}</span>}
        />
      </div>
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
    </section>
  )
}
