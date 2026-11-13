import { useState } from 'react'
import { FormGrid } from '@/components/molecules/form-grid'
import { ModalShell } from '@/components/molecules/modal-shell'
import { CustomSelect, DatePickerInput, INPUT_MOBILE } from '@/components/shared/form-fields'
import { CancelButton } from '@/components/ui/action-buttons'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Label } from '@/components/ui/label'
import { NumberInput } from '@/components/ui/number-input'
import { todayInBogota } from '@/lib/dates'
import {
  CLOSE_REASONS,
  CLOSE_REASON_HINT,
  CLOSE_REASON_LABEL,
  LOSS_CAUSES,
  LOSS_CAUSE_LABEL,
  activeArea,
  cropDisplayName,
  fmtDay,
  fmtHa,
  type CloseReason,
  type Crop,
  type CropClosure,
  type LossCause,
  type PartialLoss,
} from './types'

const NOTE_CLS =
  'w-full px-3 py-2.5 border border-border rounded-lg text-md text-foreground bg-white placeholder:text-placeholder transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring resize-none field-sizing-content min-h-10 max-md:rounded-xl max-md:px-3.5 max-md:text-base'
const NOTE_MAX = 500

/** How the cycle stands, the same badge in the table, the cards and the detail sheet. */
export function CycleBadge({ crop, className }: { crop: Crop; className?: string }) {
  if (!crop.close_reason)
    return (
      <Badge tone="success" className={className}>
        En curso
      </Badge>
    )
  const tone =
    crop.close_reason === 'perdida_total'
      ? 'error'
      : crop.close_reason === 'cosecha_final'
        ? 'info'
        : 'neutral'
  return (
    <Badge tone={tone} className={className}>
      {CLOSE_REASON_LABEL[crop.close_reason]}
    </Badge>
  )
}

/**
 * "Cerrar ciclo": the crop leaves the active area without being deleted, so its
 * production batches and its history stay. What it sold is already in Producción, so
 * closing it moves no figure of Finanzas.
 */
export function CloseCycleModal({
  crop,
  onCancel,
  onConfirm,
}: {
  crop: Crop
  onCancel: () => void
  onConfirm: (closure: CropClosure) => Promise<void>
}) {
  const today = todayInBogota()
  const [reason, setReason] = useState<CloseReason>('cosecha_final')
  const [closedAt, setClosedAt] = useState(today)
  const [lossCause, setLossCause] = useState<LossCause | ''>('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const minDate = crop.planting_date || undefined
  const dateError = !closedAt
    ? 'Elige la fecha de cierre.'
    : closedAt > today
      ? 'La fecha de cierre no puede ser futura.'
      : minDate && closedAt < minDate
        ? 'No puede ser anterior a la siembra.'
        : null
  const causeMissing = reason === 'perdida_total' && !lossCause
  const noteMissing = reason === 'otro' && note.trim() === ''
  const valid = !dateError && !causeMissing && !noteMissing && !busy

  return (
    <ModalShell
      icon="flag-triangle-right"
      tone="warning"
      size="sm"
      title={`Cerrar el ciclo de ${cropDisplayName(crop)}`}
      subtitle={`${crop.code}: sale del área en producción sin borrar su historial.`}
      onClose={onCancel}
      footer={
        <>
          <CancelButton onClick={onCancel} />
          <Button
            variant="primary"
            iconLeft={<Icon name="flag-triangle-right" size={16} />}
            disabled={!valid}
            onClick={async () => {
              setBusy(true)
              try {
                await onConfirm({ reason, closedAt, lossCause, note })
              } finally {
                setBusy(false)
              }
            }}
          >
            Cerrar ciclo
          </Button>
        </>
      }
    >
      <FormGrid>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="close-reason" required className="mb-0">
            Motivo
          </Label>
          <CustomSelect
            id="close-reason"
            value={CLOSE_REASON_LABEL[reason]}
            options={CLOSE_REASONS.map((r) => CLOSE_REASON_LABEL[r])}
            onChange={(v) => {
              const next = CLOSE_REASONS.find((r) => CLOSE_REASON_LABEL[r] === v) ?? 'cosecha_final'
              setReason(next)
              if (next !== 'perdida_total') setLossCause('')
            }}
          />
          <span className="text-xs text-muted-foreground">{CLOSE_REASON_HINT[reason]}</span>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="close-date" required className="mb-0">
            Fecha de cierre
          </Label>
          <DatePickerInput
            id="close-date"
            value={closedAt}
            onChange={setClosedAt}
            max={today}
            min={minDate}
          />
          {dateError && <span className="text-xs text-destructive">{dateError}</span>}
        </div>
        {reason === 'perdida_total' && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="close-cause" required className="mb-0">
              Causa de la pérdida
            </Label>
            <CustomSelect
              id="close-cause"
              value={lossCause ? LOSS_CAUSE_LABEL[lossCause] : ''}
              options={LOSS_CAUSES.map((c) => LOSS_CAUSE_LABEL[c])}
              placeholder="Seleccionar causa…"
              onChange={(v) =>
                setLossCause(LOSS_CAUSES.find((c) => LOSS_CAUSE_LABEL[c] === v) ?? '')
              }
            />
          </div>
        )}
        <div className="flex flex-col gap-1.5">
          <Label
            htmlFor="close-note"
            required={reason === 'otro'}
            optional={reason !== 'otro'}
            className="mb-0"
          >
            Notas
          </Label>
          <textarea
            id="close-note"
            className={NOTE_CLS}
            rows={2}
            maxLength={NOTE_MAX}
            placeholder={
              reason === 'otro'
                ? 'Por qué termina: se arrendó el lote, se vendió en pie…'
                : 'Detalles del cierre'
            }
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <span className="text-xs text-muted-foreground text-right">
            {note.length}/{NOTE_MAX}
          </span>
        </div>
      </FormGrid>
      <p className="mt-4 mb-0 text-xs text-muted-foreground">
        Lo que vendió sigue en sus lotes de Producción y sus costos en Finanzas: cerrar el ciclo no
        cambia ninguna cifra. Puedes reabrirlo si te equivocas.
      </p>
    </ModalShell>
  )
}

/** Confirmation of "Reabrir ciclo". */
export function ReopenCycleModal({
  crop,
  onCancel,
  onConfirm,
}: {
  crop: Crop
  onCancel: () => void
  onConfirm: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  return (
    <ModalShell
      icon="rotate-ccw"
      size="sm"
      title="Reabrir ciclo"
      subtitle={`${crop.code} · ${cropDisplayName(crop)}`}
      onClose={onCancel}
      footer={
        <>
          <CancelButton onClick={onCancel} />
          <Button
            variant="primary"
            iconLeft={<Icon name="rotate-ccw" size={16} />}
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                await onConfirm()
              } finally {
                setBusy(false)
              }
            }}
          >
            Reabrir ciclo
          </Button>
        </>
      }
    >
      <p className="m-0 text-md text-foreground">
        El cultivo vuelve a estar en curso y se borra su cierre (
        {crop.close_reason ? CLOSE_REASON_LABEL[crop.close_reason] : ''}, {fmtDay(crop.closed_at)}).
        Úsalo si lo cerraste por error.
      </p>
    </ModalShell>
  )
}

/**
 * "Registrar pérdida": part of the area is lost (frost, a pest) and the cycle goes on.
 * The hectares leave the active area; losing all of it is a total loss, which closes
 * the cycle instead.
 */
export function PartialLossModal({
  crop,
  onCancel,
  onConfirm,
}: {
  crop: Crop
  onCancel: () => void
  onConfirm: (loss: PartialLoss) => Promise<void>
}) {
  const today = todayInBogota()
  const [date, setDate] = useState(today)
  const [area, setArea] = useState('')
  const [cause, setCause] = useState<LossCause | ''>('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const remaining = activeArea(crop)
  const minDate = crop.planting_date || undefined
  const areaNum = area === '' ? null : Number(area)
  const dateError = !date
    ? 'Elige la fecha de la pérdida.'
    : date > today
      ? 'La fecha no puede ser futura.'
      : minDate && date < minDate
        ? 'No puede ser anterior a la siembra.'
        : null
  const areaError =
    areaNum === null
      ? null
      : !(areaNum > 0)
        ? 'Debe ser mayor a 0.'
        : areaNum >= remaining
          ? `Quedan ${fmtHa(remaining)} ha en producción: si se perdió todo, cierra el ciclo con el motivo Pérdida total.`
          : null
  const valid = !dateError && areaNum !== null && !areaError && !!cause && !busy

  return (
    <ModalShell
      icon="cloud-hail"
      tone="warning"
      size="sm"
      title="Registrar pérdida parcial"
      subtitle={`${crop.code} · ${cropDisplayName(crop)}: ${fmtHa(remaining)} ha en producción`}
      onClose={onCancel}
      footer={
        <>
          <CancelButton onClick={onCancel} />
          <Button
            variant="primary"
            iconLeft={<Icon name="cloud-hail" size={16} />}
            disabled={!valid}
            onClick={async () => {
              if (!cause || areaNum === null) return
              setBusy(true)
              try {
                await onConfirm({
                  date,
                  area_hectares: areaNum.toFixed(2),
                  cause,
                  note: note.trim(),
                })
              } finally {
                setBusy(false)
              }
            }}
          >
            Registrar pérdida
          </Button>
        </>
      }
    >
      <FormGrid>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="loss-area" required className="mb-0">
            Hectáreas perdidas
          </Label>
          <NumberInput
            id="loss-area"
            className={INPUT_MOBILE}
            suffix="ha"
            placeholder="0,5"
            value={area}
            onValueChange={setArea}
          />
          {areaError && <span className="text-xs text-destructive">{areaError}</span>}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="loss-date" required className="mb-0">
            Fecha
          </Label>
          <DatePickerInput
            id="loss-date"
            value={date}
            onChange={setDate}
            max={today}
            min={minDate}
          />
          {dateError && <span className="text-xs text-destructive">{dateError}</span>}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="loss-cause" required className="mb-0">
            Causa
          </Label>
          <CustomSelect
            id="loss-cause"
            value={cause ? LOSS_CAUSE_LABEL[cause] : ''}
            options={LOSS_CAUSES.map((c) => LOSS_CAUSE_LABEL[c])}
            placeholder="Seleccionar causa…"
            onChange={(v) => setCause(LOSS_CAUSES.find((c) => LOSS_CAUSE_LABEL[c] === v) ?? '')}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="loss-note" optional className="mb-0">
            Notas
          </Label>
          <textarea
            id="loss-note"
            className={NOTE_CLS}
            rows={2}
            maxLength={NOTE_MAX}
            placeholder="Qué pasó: helada, roya, inundación…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      </FormGrid>
    </ModalShell>
  )
}
