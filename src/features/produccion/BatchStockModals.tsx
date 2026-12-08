import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FormField, FormModal, NotesField } from '@/components/molecules/form-modal'
import { InfoCard } from '@/components/molecules/info-card'
import { CustomSelect, DatePickerInput } from '@/components/shared/form-fields'
import { Button } from '@/components/ui/button'
import { CancelButton, SaveButton } from '@/components/ui/action-buttons'
import { Icon } from '@/components/ui/icon'
import { Input } from '@/components/ui/input'
import { NumberInput } from '@/components/ui/number-input'
import { QTY_DECIMALS, fmtQty, quantityFromClean } from '@/lib/quantity'
import { todayInBogota } from '@/lib/dates'
import {
  EXIT_REASONS,
  EXIT_REASON_LABEL,
  type ExitReason,
  type MovementDraft,
} from '@/hooks/useBatchMovements'
import type { LoteProd } from '@/features/produccion/types'

type Reason = ExitReason | 'venta'

/**
 * "Registrar salida" of a batch: what happened to part of what it produced. A
 * sale is not saved here: it opens the new-sale form of Finanzas with the
 * batch, quantity and date filled in (the buyer, price and payment go there),
 * so it is recorded once; the other reasons are saved here.
 */
export function BatchExitModal({
  batch,
  available,
  onCancel,
  onSave,
}: {
  batch: LoteProd
  available: number
  onCancel: () => void
  onSave: (d: MovementDraft) => Promise<void>
}) {
  const navigate = useNavigate()
  const today = todayInBogota()
  const [reason, setReason] = useState<Reason>('venta')
  const [quantity, setQuantity] = useState('')
  const [date, setDate] = useState(today)
  const [detail, setDetail] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const q = quantityFromClean(quantity)
  const qtyError =
    quantity.trim() === ''
      ? null
      : q === null || q <= 0
        ? 'La cantidad debe ser mayor que 0.'
        : q > available
          ? `Solo quedan ${fmtQty(available)} ${batch.unidad}.`
          : null
  const valid =
    q !== null && !qtyError && date >= batch.fecha && (reason !== 'otro' || detail.trim())

  const submit = async () => {
    if (!valid || busy || reason === 'venta') return
    setBusy(true)
    try {
      await onSave({
        batch: batch._uuid,
        kind: 'salida',
        reason: reason as ExitReason,
        reasonDetail: detail,
        quantity: q ?? 0,
        date,
        note,
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <FormModal
      icon="package-minus"
      title="Registrar salida"
      subtitle={`${batch.id || batch.producto} · quedan ${fmtQty(available)} ${batch.unidad}`}
      onClose={onCancel}
      legend
      footer={
        <>
          <CancelButton onClick={onCancel} />
          {reason === 'venta' ? (
            <Button
              variant="primary"
              iconLeft={<Icon name="hand-coins" size={16} />}
              disabled={!valid}
              onClick={() =>
                navigate(
                  `/finanzas?${new URLSearchParams({ tab: 'ventas', lote: batch._uuid, cantidad: String(q), fecha: date })}`,
                )
              }
            >
              Continuar en Finanzas
            </Button>
          ) : (
            <SaveButton disabled={!valid || busy} onClick={submit}>
              Guardar salida
            </SaveButton>
          )}
        </>
      }
    >
      <div className="md:col-span-2">
        <FormField id="salida-motivo" label="Motivo" required>
          <CustomSelect
            id="salida-motivo"
            value={reason}
            options={(['venta', ...EXIT_REASONS] as Reason[]).map((r) => ({
              value: r,
              label: EXIT_REASON_LABEL[r],
            }))}
            onChange={(v) => setReason(v as Reason)}
          />
        </FormField>
      </div>
      <FormField
        id="salida-cantidad"
        label={`Cantidad (${batch.unidad})`}
        required
        error={qtyError}
      >
        <NumberInput
          id="salida-cantidad"
          invalid={!!qtyError}
          placeholder="0"
          decimals={QTY_DECIMALS}
          value={quantity}
          onValueChange={setQuantity}
        />
      </FormField>
      <FormField
        id="salida-fecha"
        label="Fecha"
        required
        error={date < batch.fecha ? 'No puede ser anterior a la fecha del lote.' : null}
      >
        <DatePickerInput value={date} onChange={setDate} min={batch.fecha} max={today} />
      </FormField>
      {reason === 'otro' && (
        <div className="md:col-span-2">
          <FormField id="salida-detalle" label="¿Qué pasó?" required>
            <Input
              id="salida-detalle"
              maxLength={255}
              placeholder="Ej.: Muestra para el laboratorio"
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
            />
          </FormField>
        </div>
      )}
      {reason === 'venta' ? (
        <p className="m-0 text-sm text-muted-foreground md:col-span-2">
          En Finanzas completas el cliente, el precio y si ya te pagaron. Al guardar la venta se
          descuenta de lo que queda del lote.
        </p>
      ) : (
        <div className="md:col-span-2">
          <NotesField id="salida-notas" value={note} onChange={setNote} />
        </div>
      )}
    </FormModal>
  )
}

/**
 * "Ajustar stock": the recorded quantity was wrong. The producer writes
 * what there really is and why; the difference is saved as an adjustment, as
 * in Insumos.
 */
export function BatchAdjustModal({
  batch,
  available,
  onCancel,
  onSave,
}: {
  batch: LoteProd
  available: number
  onCancel: () => void
  onSave: (d: MovementDraft) => Promise<void>
}) {
  const today = todayInBogota()
  const [counted, setCounted] = useState('')
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const n = quantityFromClean(counted)
  const delta = n === null ? null : Math.round((n - available) * 1000) / 1000
  const valid = n !== null && n >= 0 && delta !== 0 && why.trim()

  const submit = async () => {
    if (!valid || busy || delta === null) return
    setBusy(true)
    try {
      await onSave({
        batch: batch._uuid,
        kind: 'ajuste',
        reason: 'correccion',
        reasonDetail: why,
        quantity: delta,
        date: today,
        note: '',
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <FormModal
      icon="arrow-up-down"
      title="Ajustar stock"
      subtitle={`${batch.id || batch.producto} · hoy figuran ${fmtQty(available)} ${batch.unidad}`}
      onClose={onCancel}
      footer={
        <>
          <CancelButton onClick={onCancel} />
          <SaveButton disabled={!valid || busy} onClick={submit}>
            Guardar ajuste
          </SaveButton>
        </>
      }
    >
      <FormField
        id="ajuste-real"
        label={`Cantidad real (${batch.unidad})`}
        required
        hint={
          delta != null && delta !== 0
            ? `${delta > 0 ? 'Suma' : 'Resta'} ${fmtQty(Math.abs(delta))} ${batch.unidad}.`
            : 'Lo que de verdad queda del lote.'
        }
      >
        <NumberInput
          id="ajuste-real"
          placeholder={String(available)}
          decimals={QTY_DECIMALS}
          value={counted}
          onValueChange={setCounted}
        />
      </FormField>
      <FormField id="ajuste-motivo" label="Motivo de la corrección" required>
        <Input
          id="ajuste-motivo"
          maxLength={255}
          placeholder="Ej.: Conteo físico del día"
          value={why}
          onChange={(e) => setWhy(e.target.value)}
        />
      </FormField>
    </FormModal>
  )
}

/**
 * "Anular lote": the batch was recorded by mistake. Its supplies go back to the
 * stock, its sales and linked expenses are deleted with their payments, and the
 * record stays, marked Anulado, with the reason.
 */
export function BatchVoidModal({
  batch,
  onCancel,
  onConfirm,
}: {
  batch: LoteProd
  onCancel: () => void
  onConfirm: (reason: string) => Promise<void>
}) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <FormModal
      icon="ban"
      title="Anular lote"
      subtitle={`${batch.id || batch.producto} · ${batch.productoNombre || batch.producto}`}
      onClose={onCancel}
      legend={false}
      footer={
        <>
          <CancelButton onClick={onCancel} />
          <Button
            variant="danger-solid"
            iconLeft={<Icon name="ban" size={16} />}
            disabled={!reason.trim() || busy}
            onClick={async () => {
              setBusy(true)
              try {
                await onConfirm(reason.trim())
              } finally {
                setBusy(false)
              }
            }}
          >
            Anular lote
          </Button>
        </>
      }
    >
      <InfoCard
        size="md"
        className="rounded-xl md:col-span-2"
        lead="Úsalo si el lote se registró por error."
        items={[
          'Los insumos que consumió vuelven al stock y sus salidas dejan de contar.',
          'Se eliminan sus ventas y los gastos vinculados, con sus cobros y pagos.',
          'El lote queda en el historial como Anulado.',
          'Funciona sin conexión: se sincroniza al volver.',
        ]}
      />
      <div className="md:col-span-2">
        <FormField id="anular-motivo" label="Motivo" required>
          <Input
            id="anular-motivo"
            maxLength={255}
            placeholder="Ej.: Lote duplicado"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </FormField>
      </div>
    </FormModal>
  )
}
