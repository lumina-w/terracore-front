import { useState } from 'react'
import { FormGrid } from '@/components/molecules/form-grid'
import { NotesInput } from '@/components/molecules/form-modal'
import { CreatedAtValue } from '@/components/molecules/created-at-field'
import { IconButton } from '@/components/ui/icon-button'
import { Icon } from '@/components/ui/icon'
import { NumberValueInput } from '@/components/ui/number-input'
import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import { useRole } from '@/hooks/useRole'
import { usePayments } from '@/hooks/useMoneyRecords'
import { cn } from '@/lib/utils'
import { fmtDate, fmtMoney, todayISO } from '@/features/finance/format'
import { outstandingFor, paidFor } from '@/features/finance/moneyService'
import {
  PAYMENT_METHOD_LABEL,
  type Payment,
  type PaymentMethod,
  type PaymentTarget,
} from '@/features/finance/moneyTypes'
import { Field, ModalShell, inputCls } from '@/features/finance/ui'
import { CustomSelect } from '@/components/shared/form-fields'
import { useToast } from '@/hooks/useToast'
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm'

const VERB: Record<PaymentTarget, { title: string; noun: string }> = {
  sale: { title: 'Cobros', noun: 'cobro' },
  expense: { title: 'Pagos', noun: 'pago' },
  purchase: { title: 'Pagos', noun: 'pago' },
}

/**
 * The payments of one sale, expense or purchase, and the form to add one,
 * partial or full. The amount starts at what is still owed and cannot go past
 * it; the server checks the same rule.
 */
export function PaymentsPanel({
  target,
  targetId,
  label,
  amount,
  facility,
  onClose,
}: {
  target: PaymentTarget
  targetId: string
  /** What the record is, for the title ("Venta: Queso"). */
  label: string
  /** What the record is worth: the sale total, the expense amount, the purchase total. */
  amount: number
  facility: string | null
  onClose: () => void
}) {
  const { payments, create, remove } = usePayments()
  const { canWrite, canDelete } = useRole()
  const own = payments.filter((p) => p.target === target && p.targetId === targetId)
  const paid = paidFor(own, targetId)
  const owed = outstandingFor(amount, own, targetId)
  const verb = VERB[target]
  const showToast = useToast()
  const Noun = verb.noun[0].toUpperCase() + verb.noun.slice(1)
  const deleteConfirm = useDeleteConfirm()
  const removePayment = (p: Payment) =>
    deleteConfirm.ask({
      title: `Eliminar ${verb.noun}`,
      question: (
        <>
          ¿Seguro que quieres eliminar el {verb.noun} de <strong>{fmtMoney(p.amount)}</strong> del{' '}
          {fmtDate(p.date)}?
        </>
      ),
      onConfirm: async () => {
        await remove(p.id)
        showToast(`${Noun} eliminado`)
      },
    })

  const [value, setValue] = useState<number | null>(owed || null)
  const [date, setDate] = useState(todayISO())
  const [method, setMethod] = useState<PaymentMethod>('efectivo')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (!canWrite || owed <= 0) {
      onClose()
      return
    }
    if (!value || value <= 0) {
      setError('El valor debe ser mayor que 0.')
      return
    }
    if (value > owed) {
      setError(`Supera el saldo pendiente (${fmtMoney(owed)}).`)
      return
    }
    if (!date) {
      setError('La fecha es obligatoria.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await create({ target, targetId, date, amount: value, method, notes }, facility)
      showToast(`${Noun} de ${fmtMoney(value)} registrado`)
      setValue(null)
      setNotes('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <ModalShell
        title={`${verb.title} · ${label}`}
        icon="wallet"
        onClose={onClose}
        onSubmit={submit}
        saving={saving}
        error={error}
      >
        <dl className="grid grid-cols-3 gap-3 text-sm">
          <div>
            <dt className="text-muted-foreground">Valor</dt>
            <dd className="font-semibold tabular-nums">{fmtMoney(amount)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{target === 'sale' ? 'Cobrado' : 'Pagado'}</dt>
            <dd className="font-semibold tabular-nums">{fmtMoney(paid)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Pendiente</dt>
            <dd
              className={cn('font-semibold tabular-nums', owed > 0 && 'text-warning-900')}
              data-testid="payment-owed"
            >
              {fmtMoney(owed)}
            </dd>
          </div>
        </dl>

        {own.length > 0 && (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {own.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span>
                  {fmtDate(p.date)} · {PAYMENT_METHOD_LABEL[p.method]}
                  {p.notes && <span className="text-muted-foreground"> · {p.notes}</span>}
                  <DirtyIndicator isDirty={p.pending} />
                </span>
                <span className="flex items-center gap-2">
                  <span className="tabular-nums font-medium">{fmtMoney(p.amount)}</span>
                  {canDelete && (
                    <IconButton
                      variant="ghost"
                      size="sm"
                      aria-label={`Eliminar ${verb.noun}`}
                      onClick={() => removePayment(p)}
                    >
                      <Icon name="trash-2" size={14} />
                    </IconButton>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}

        {canWrite && owed > 0 && (
          <FormGrid>
            <Field id="payment-amount" label={`Valor del ${verb.noun}`} required>
              <NumberValueInput
                bare
                id="payment-amount"
                className={inputCls}
                value={value}
                onValueChange={setValue}
              />
            </Field>
            <Field id="payment-date" label="Fecha" required>
              <input
                id="payment-date"
                type="date"
                className={inputCls}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </Field>
            <Field id="payment-method" label="Medio" required>
              <CustomSelect
                id="payment-method"
                value={method}
                onChange={(v) => setMethod(v as PaymentMethod)}
                options={Object.entries(PAYMENT_METHOD_LABEL).map(([v, l]) => ({
                  value: v,
                  label: l,
                }))}
              />
            </Field>
            <Field id="payment-created-at" label="Fecha de creación">
              <CreatedAtValue id="payment-created-at" className={inputCls} />
            </Field>
            <Field id="payment-notes" label="Notas" optional>
              <NotesInput
                id="payment-notes"
                className={inputCls}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </Field>
          </FormGrid>
        )}
      </ModalShell>
      {deleteConfirm.modal}
    </>
  )
}

/** The balance cell of a sale, expense or purchase row, with the button to its payments. */
export function BalanceCell({
  owed,
  settled,
  onOpen,
}: {
  owed: number
  settled: string
  onOpen: () => void
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-sm tabular-nums cursor-pointer',
        'hover:bg-muted focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
        owed > 0 ? 'text-warning-900 font-semibold' : 'text-success-900',
      )}
    >
      {owed > 0 ? fmtMoney(owed) : settled}
      <Icon name="wallet" size={12} />
    </button>
  )
}
