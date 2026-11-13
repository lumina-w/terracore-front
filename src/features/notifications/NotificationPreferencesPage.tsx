import { useState } from 'react'
import { ListSkeleton } from '@/components/ui/skeleton'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft, MessageCircle, Smartphone } from 'lucide-react'
import { AppLayout } from '@/components/layout/AppLayout'
import { PageHeader } from '@/components/molecules/page-header'
import { SectionCard } from '@/components/molecules/section-card'
import { Notice } from '@/components/molecules/notice'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Switch } from '@/components/ui/switch'
import { useNotificationPreferences } from '@/hooks/useNotificationPreferences'

export function NotificationPreferencesPage() {
  const navigate = useNavigate()
  const { data, loading, saving, error, queued, save } = useNotificationPreferences()
  const [saveError, setSaveError] = useState<string | null>(null)

  const run = async (changes: Parameters<typeof save>[0]) => {
    setSaveError(null)
    try {
      await save(changes)
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'No pudimos guardar tus preferencias.')
    }
  }

  const toggleCategory = (key: string, on: boolean) => {
    if (!data) return
    const current = new Set(data.whatsapp_categories)
    if (on) current.add(key)
    else current.delete(key)
    void run({
      whatsapp_categories: data.categories.map((c) => c.key).filter((k) => current.has(k)),
    })
  }

  const needsPhone = !!data && !data.phone_valid
  // Opted in, but the phone changed since: the backend stops sending until it is confirmed again.
  const needsReconfirm =
    !!data && data.whatsapp_enabled && !data.whatsapp_active && data.phone_valid

  return (
    <AppLayout>
      <div className="mx-auto flex w-full max-w-[720px] flex-col gap-3.5 p-4 md:gap-5 md:p-6 lg:p-8">
        <PageHeader
          title="Preferencias de avisos"
          subtitle="Elige cómo quieres enterarte de las alertas de tu finca."
          actions={
            <Button
              variant="secondary"
              iconLeft={<ChevronLeft size={16} />}
              onClick={() => navigate('/actividad')}
            >
              Notificaciones
            </Button>
          }
        />

        {loading && <ListSkeleton rows={4} label="Cargando tus preferencias…" />}
        {error && !data && <Notice tone="error">{error}</Notice>}
        {saveError && <Notice tone="error">{saveError}</Notice>}
        {queued && (
          <Notice tone="info">Guardamos el cambio. Se aplicará cuando vuelva la conexión.</Notice>
        )}

        {data && (
          <>
            <SectionCard
              title="WhatsApp"
              subtitle="Recibe las alertas importantes en tu WhatsApp. Está apagado hasta que lo actives."
            >
              <div className="flex flex-col gap-4 p-4">
                {!data.whatsapp_available && (
                  <Notice tone="info">
                    Los avisos por WhatsApp aún no están disponibles en tu cuenta. Puedes dejar tu
                    preferencia lista y se aplicará cuando se habiliten.
                  </Notice>
                )}
                <div className="flex items-start gap-3">
                  <MessageCircle size={20} className="mt-0.5 shrink-0 text-muted-foreground" />
                  <div className="flex flex-1 flex-col gap-1">
                    <Switch
                      checked={data.whatsapp_enabled}
                      disabled={saving || (needsPhone && !data.whatsapp_enabled)}
                      onCheckedChange={(v) => void run({ whatsapp_enabled: v })}
                      label="Recibir avisos por WhatsApp"
                    />
                    <p className="m-0 text-sm text-muted-foreground">
                      {data.phone_valid
                        ? `Los enviaremos al número ${data.phone_masked}. Al activarlo autorizas que TerraCore te escriba a ese número por WhatsApp; puedes apagarlo cuando quieras.`
                        : 'No tienes un teléfono válido en tu perfil.'}
                    </p>
                  </div>
                </div>

                {needsPhone && (
                  <Notice tone="warning">
                    Agrega en tu perfil un teléfono con indicativo, por ejemplo +57 3001234567, para
                    activar WhatsApp.
                  </Notice>
                )}
                {needsReconfirm && (
                  <Notice tone="warning">
                    Cambiaste de teléfono. Apaga y vuelve a activar WhatsApp para autorizar el
                    número nuevo.
                  </Notice>
                )}

                {data.whatsapp_enabled && (
                  <fieldset className="m-0 flex flex-col gap-2.5 border-0 p-0">
                    <legend className="mb-1 text-md font-medium text-foreground">
                      Qué avisos quieres recibir
                    </legend>
                    {data.categories.map((c) => (
                      <Checkbox
                        key={c.key}
                        label={c.label}
                        checked={data.whatsapp_categories.includes(c.key)}
                        disabled={saving}
                        onCheckedChange={(v) => toggleCategory(c.key, v)}
                      />
                    ))}
                  </fieldset>
                )}
              </div>
            </SectionCard>

            <SectionCard
              title="Avisos en este dispositivo"
              subtitle="Por ahora las alertas se ven dentro de TerraCore, en Notificaciones."
            >
              <div className="flex items-start gap-3 p-4">
                <Smartphone size={20} className="mt-0.5 shrink-0 text-muted-foreground" />
                <p className="m-0 text-sm text-muted-foreground">
                  Los avisos del dispositivo con la app instalada aún no están disponibles.
                </p>
              </div>
            </SectionCard>
          </>
        )}
      </div>
    </AppLayout>
  )
}
