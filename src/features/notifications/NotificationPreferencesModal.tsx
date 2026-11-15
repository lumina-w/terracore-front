import { useState } from 'react'
import { ListSkeleton } from '@/components/ui/skeleton'
import { BellRing, MessageCircle, Smartphone } from 'lucide-react'
import { ModalFrame } from '@/components/molecules/modal-frame'
import { SectionCard } from '@/components/molecules/section-card'
import { Notice } from '@/components/molecules/notice'
import { Checkbox } from '@/components/ui/checkbox'
import { Switch } from '@/components/ui/switch'
import { useNotificationPreferences } from '@/hooks/useNotificationPreferences'
import { isWebPushSupported } from '@/lib/webPush'

/** WhatsApp and Web Push opt-in and their categories, opened from Notificaciones. */
export function NotificationPreferencesModal({ onClose }: { onClose: () => void }) {
  const { data, loading, saving, error, queued, save, enableWebPush, disableWebPush } =
    useNotificationPreferences()
  const [saveError, setSaveError] = useState<string | null>(null)
  const pushSupported = isWebPushSupported()

  const run = async (changes: Parameters<typeof save>[0]) => {
    setSaveError(null)
    try {
      await save(changes)
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'No pudimos guardar tus preferencias.')
    }
  }

  const toggleWebPush = async (on: boolean) => {
    if (!data) return
    setSaveError(null)
    try {
      if (on) {
        if (data.webpush_vapid_public_key) {
          await enableWebPush(data.webpush_vapid_public_key)
        } else {
          await save({ webpush_enabled: true })
        }
      } else {
        await disableWebPush()
      }
    } catch (e) {
      setSaveError(
        e instanceof Error ? e.message : 'No pudimos actualizar los avisos del dispositivo.',
      )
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

  const toggleWebPushCategory = (key: string, on: boolean) => {
    if (!data) return
    const current = new Set(data.webpush_categories ?? data.categories.map((c) => c.key))
    if (on) current.add(key)
    else current.delete(key)
    void run({
      webpush_categories: data.categories.map((c) => c.key).filter((k) => current.has(k)),
    })
  }

  const needsPhone = !!data && !data.phone_valid
  // Opted in, but the phone changed since: the backend stops sending until it is confirmed again.
  const needsReconfirm =
    !!data && data.whatsapp_enabled && !data.whatsapp_active && data.phone_valid

  return (
    <ModalFrame
      icon={<BellRing size={20} />}
      title="Preferencias de notificaciones"
      subtitle="Elige cómo quieres enterarte de las alertas de tu finca."
      onClose={onClose}
    >
      <div className="flex flex-col gap-3.5">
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
              subtitle="Recibe alertas en tu celular o computador cuando tengas la app instalada."
            >
              <div className="flex flex-col gap-4 p-4">
                {!pushSupported ? (
                  <div className="flex items-start gap-3">
                    <Smartphone size={20} className="mt-0.5 shrink-0 text-muted-foreground" />
                    <p className="m-0 text-sm text-muted-foreground">
                      Instala TerraCore en tu dispositivo o usa un navegador compatible con
                      notificaciones push para activarlas aquí.
                    </p>
                  </div>
                ) : (
                  <>
                    {!data.webpush_available && (
                      <Notice tone="info">
                        Los avisos del dispositivo aún no están habilitados en el servidor. Puedes
                        dejar tu preferencia lista y activar este dispositivo cuando estén activos.
                      </Notice>
                    )}
                    <div className="flex items-start gap-3">
                      <Smartphone size={20} className="mt-0.5 shrink-0 text-muted-foreground" />
                      <div className="flex flex-1 flex-col gap-1">
                        <Switch
                          checked={Boolean(
                            data.webpush_enabled &&
                            (data.webpush_active || !data.webpush_vapid_public_key),
                          )}
                          disabled={saving}
                          onCheckedChange={(v) => void toggleWebPush(v)}
                          label="Recibir avisos en este dispositivo"
                        />
                        <p className="m-0 text-sm text-muted-foreground">
                          {data.webpush_active
                            ? `Activo en ${data.webpush_subscriptions_count ?? 1} dispositivo(s). Puedes apagarlo cuando quieras.`
                            : 'Te pediremos permiso en el navegador para mostrar notificaciones en este dispositivo.'}
                        </p>
                      </div>
                    </div>

                    {data.webpush_enabled && (
                      <fieldset className="m-0 flex flex-col gap-2.5 border-0 p-0">
                        <legend className="mb-1 text-md font-medium text-foreground">
                          Qué avisos quieres recibir en el dispositivo
                        </legend>
                        {data.categories.map((c) => {
                          const selected =
                            data.webpush_categories ?? data.categories.map((cat) => cat.key)
                          return (
                            <Checkbox
                              key={`wp-${c.key}`}
                              label={c.label}
                              checked={selected.includes(c.key)}
                              disabled={saving}
                              onCheckedChange={(v) => toggleWebPushCategory(c.key, v)}
                            />
                          )
                        })}
                      </fieldset>
                    )}
                  </>
                )}
              </div>
            </SectionCard>
          </>
        )}
      </div>
    </ModalFrame>
  )
}
