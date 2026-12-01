import { useEffect, useId, useRef, useState } from 'react'
import { TextAction } from '@/components/ui/text-action'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Icon } from '@/components/ui/icon'
import { Notice } from '@/components/molecules/notice'
import { cn } from '@/lib/utils'
import {
  VERIFICATION_IMAGE_ACCEPT,
  VERIFICATION_RUT_ACCEPT,
  getVerification,
  submitVerification,
  verificationFileError,
  type VerificationStatus,
} from '@/features/usuarios/usuariosService'
import { useToast } from '@/hooks/useToast'

type Slot = 'idFront' | 'idBack' | 'rut'

const SLOTS: { key: Slot; label: string; hint: string; allowPdf: boolean; optional?: boolean }[] = [
  {
    key: 'idFront',
    label: 'Documento, frente',
    hint: 'Foto JPG, PNG o WEBP',
    allowPdf: false,
  },
  {
    key: 'idBack',
    label: 'Documento, reverso',
    hint: 'Foto JPG, PNG o WEBP',
    allowPdf: false,
  },
  {
    key: 'rut',
    label: 'RUT de la empresa',
    hint: 'PDF o foto, opcional',
    allowPdf: true,
    optional: true,
  },
]

function FilePick({
  label,
  hint,
  accept,
  file,
  error,
  disabled,
  onPick,
}: {
  label: string
  hint: string
  accept: string
  file: File | null
  error: string | null
  disabled?: boolean
  onPick: (f: File | undefined) => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  const id = useId()
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        disabled={disabled}
        aria-describedby={id}
        onClick={() => ref.current?.click()}
        className={cn(
          'flex min-h-[64px] cursor-pointer flex-col items-start justify-center gap-0.5 rounded-xl border border-dashed px-3 py-2.5 text-left',
          'transition-colors duration-[120ms] hover:bg-muted focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
          file ? 'border-primary bg-primary-50' : 'border-border bg-white',
          error && 'border-destructive',
        )}
      >
        <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <Icon name={file ? 'check' : 'upload'} size={14} />
          {label}
        </span>
        <span id={id} className="w-full truncate text-xs text-muted-foreground">
          {file ? file.name : hint}
        </span>
      </button>
      <input
        ref={ref}
        type="file"
        accept={accept}
        className="hidden"
        aria-label={label}
        tabIndex={-1}
        onChange={(e) => {
          onPick(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      {error && <span className="text-xs font-medium text-destructive-900">{error}</span>}
    </div>
  )
}

function StatusBadge({ s }: { s: VerificationStatus }) {
  if (s.status === 'pending') return <Badge tone="pending">En revisión</Badge>
  if (s.status === 'approved') {
    return (
      <Badge tone="success">
        {s.company_verified ? 'Identidad y NIT verificados' : 'Identidad verificada'}
      </Badge>
    )
  }
  if (s.status === 'rejected') return <Badge tone="error">Rechazada</Badge>
  return <Badge tone="neutral">Sin verificar</Badge>
}

/**
 * Optional verification of the admin's identity and the company NIT: both sides of the
 * document and, optionally, the RUT, reviewed by hand by the TerraCore team. The files are
 * deleted once reviewed.
 */
export function VerificationSection({ hasNit }: { hasNit: boolean }) {
  const [status, setStatus] = useState<VerificationStatus | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [files, setFiles] = useState<Record<Slot, File | null>>({
    idFront: null,
    idBack: null,
    rut: null,
  })
  const [errors, setErrors] = useState<Record<Slot, string | null>>({
    idFront: null,
    idBack: null,
    rut: null,
  })
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const showToast = useToast()
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [resend, setResend] = useState(false)

  useEffect(() => {
    getVerification()
      .then(setStatus)
      .catch((e) => setLoadError(e instanceof Error ? e.message : String(e)))
  }, [])

  const pick = async (slot: Slot, allowPdf: boolean, file: File | undefined) => {
    if (!file) return
    const problem = await verificationFileError(file, allowPdf)
    setErrors((p) => ({ ...p, [slot]: problem }))
    setFiles((p) => ({ ...p, [slot]: problem ? null : file }))
  }

  const ready = !!files.idFront && !!files.idBack && consent && !busy

  const send = async () => {
    if (!files.idFront || !files.idBack) return
    setBusy(true)
    setSubmitError(null)
    try {
      setStatus(
        await submitVerification({ idFront: files.idFront, idBack: files.idBack, rut: files.rut }),
      )
      setFiles({ idFront: null, idBack: null, rut: null })
      setConsent(false)
      setResend(false)
      showToast('Documentos enviados. Te avisaremos cuando terminemos la revisión')
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const showForm =
    status !== null &&
    (status.status === 'none' ||
      status.status === 'rejected' ||
      (status.status === 'approved' && resend))

  return (
    <section aria-labelledby="verification-title" className="mt-6 border-t border-border pt-5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 id="verification-title" className="m-0 text-md font-semibold text-foreground">
          Verificación de identidad y NIT
        </h3>
        {status && <StatusBadge s={status} />}
      </div>
      <p className="m-0 mb-3.5 text-xs text-muted-foreground">
        Opcional. Nuestro equipo compara tu documento y el RUT con el nombre, el documento y el NIT
        de tu perfil. Al terminar la revisión borramos los archivos.
      </p>

      {loadError && (
        <Notice tone="error" icon={<Icon name="circle-alert" size={14} className="shrink-0" />}>
          {loadError}
        </Notice>
      )}

      {status?.status === 'pending' && (
        <Notice tone="info" icon={<Icon name="clock" size={14} className="shrink-0" />}>
          Recibimos tus documentos. Te avisamos en las notificaciones cuando terminemos la revisión.
        </Notice>
      )}
      {status?.status === 'rejected' && status.rejection_reason && (
        <Notice tone="warning" icon={<Icon name="triangle-alert" size={14} className="shrink-0" />}>
          No pudimos verificar los documentos: {status.rejection_reason} Puedes enviarlos de nuevo.
        </Notice>
      )}
      {status?.status === 'approved' && !resend && (
        <TextAction
          onClick={() => setResend(true)}
          icon={<Icon name="file-up" size={13} />}
          className="text-xs"
        >
          Enviar documentos de nuevo
        </TextAction>
      )}

      {showForm && (
        <div className="mt-3.5 flex flex-col gap-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {SLOTS.map((slot) => (
              <FilePick
                key={slot.key}
                label={slot.label}
                hint={slot.key === 'rut' && !hasNit ? 'Guarda primero el NIT' : slot.hint}
                accept={slot.allowPdf ? VERIFICATION_RUT_ACCEPT : VERIFICATION_IMAGE_ACCEPT}
                file={files[slot.key]}
                error={errors[slot.key]}
                disabled={busy || (slot.key === 'rut' && !hasNit)}
                onPick={(f) => void pick(slot.key, slot.allowPdf, f)}
              />
            ))}
          </div>
          <Checkbox
            checked={consent}
            onCheckedChange={setConsent}
            label="Autorizo a TerraCore a tratar estos documentos solo para verificar mi identidad y la de la empresa (Ley 1581 de 2012). Se borran al terminar la revisión."
            className="items-start text-xs"
          />
          {submitError && (
            <p role="alert" className="m-0 text-xs font-medium text-destructive-900">
              {submitError}
            </p>
          )}
          <div className="flex justify-end">
            <Button
              variant="outline"
              iconLeft={<Icon name="shield-check" size={16} />}
              disabled={!ready}
              loading={busy}
              onClick={send}
            >
              Enviar para verificar
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}
