import { useEffect, useMemo, useState } from 'react'
import { EmptyState } from '@/components/molecules/empty-state'
import { useLiveQuery } from 'dexie-react-hooks'
import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import {
  ColumnHeads,
  DataHead,
  DataRow,
  DataTable,
  FilterBackdrop,
} from '@/components/shared/DataTable'
import { col, plainCol, useTableControls } from '@/components/shared/useTableControls'
import { DeleteConfirmModal } from '@/components/molecules/delete-confirm-modal'
import { FormGrid } from '@/components/molecules/form-grid'
import { SectionCard } from '@/components/molecules/section-card'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { NumberValueInput } from '@/components/ui/number-input'
import { TableSkeleton } from '@/components/ui/skeleton'
import { useActiveFacility } from '@/context/facility-context'
import { useFacilityLock } from '@/hooks/useFacilityLock'
import { useExpenses, usePayments, useWorkers } from '@/hooks/useMoneyRecords'
import { useRole } from '@/hooks/useRole'
import { db } from '@/lib/db'
import { blocks } from '@/lib/facilityLock'
import { cn } from '@/lib/utils'
import { FacilityField } from './FacilityField'
import { fmtDate, fmtMoney, todayISO } from './format'
import { outstandingFor } from './moneyService'
import {
  EXPENSE_CATEGORY_LABEL,
  PERSONNEL_CATEGORIES,
  type Expense,
  type ExpenseCategory,
  type ExpenseDraft,
  type Worker,
} from './moneyTypes'
import { BalanceCell, PaymentsPanel } from './PaymentsPanel'
import { Field, ModalShell, RowActions, SelectNative, inputCls, tdCls } from './ui'

type Option = { value: string; label: string }

/** Batches and health events an expense can be linked to, from the local mirror. */
function useExpenseLinks() {
  const batches = useLiveQuery(
    () => db.production_batches.filter((r) => !r.deleted_at).toArray(),
    [],
  )
  const events = useLiveQuery(() => db.vaccine_records.filter((r) => !r.deleted_at).toArray(), [])
  const animals = useLiveQuery(() => db.animals.toArray(), [])
  return useMemo(() => {
    const animalCode = new Map((animals ?? []).map((a) => [String(a.id), String(a.code ?? '')]))
    const batchOptions: Option[] = (batches ?? [])
      .map((b) => ({ value: String(b.id), label: String(b.batch_code ?? b.id) }))
      .sort((a, b) => a.label.localeCompare(b.label))
    const eventOptions: Option[] = (events ?? [])
      .map((e) => ({
        value: String(e.id),
        label: [
          String(e.applied_at ?? '').slice(0, 10),
          String(e.vaccine_name ?? e.event_type ?? 'Evento'),
          animalCode.get(String(e.animal)) ?? '',
        ]
          .filter(Boolean)
          .join(' · '),
      }))
      .sort((a, b) => b.label.localeCompare(a.label))
    return { batches: batchOptions, events: eventOptions }
  }, [batches, events, animals])
}

function emptyDraft(facilityId: string | null): ExpenseDraft {
  return {
    category: 'jornal',
    description: '',
    facility: facilityId,
    date: todayISO(),
    periodStart: null,
    periodEnd: null,
    amount: 0,
    worker: null,
    supplier: null,
    batch: null,
    healthEvents: [],
    notes: '',
  }
}

function toDraft(e: Expense): ExpenseDraft {
  const { id: _id, pending: _pending, ...draft } = e
  return draft
}

export function ExpenseForm({
  initial,
  title,
  isNew = false,
  workers,
  onClose,
  onSave,
}: {
  initial: ExpenseDraft
  title: string
  isNew?: boolean
  workers: Worker[]
  onClose: () => void
  onSave: (draft: ExpenseDraft) => Promise<void>
}) {
  const [draft, setDraft] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const links = useExpenseLinks()
  const set = <K extends keyof ExpenseDraft>(key: K, value: ExpenseDraft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }))
  const personnel = PERSONNEL_CATEGORIES.includes(draft.category)

  const submit = async () => {
    if (!draft.description.trim()) return setError('La descripción es obligatoria.')
    if (!draft.date) return setError('La fecha es obligatoria.')
    if (!(draft.amount > 0)) return setError('El valor debe ser mayor que 0.')
    if (draft.periodStart && draft.periodEnd && draft.periodEnd < draft.periodStart) {
      return setError('El fin del período no puede ser anterior al inicio.')
    }
    setSaving(true)
    setError(null)
    try {
      await onSave(draft)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <ModalShell
      title={title}
      icon="receipt"
      onClose={onClose}
      onSubmit={submit}
      saving={saving}
      error={error}
    >
      <FormGrid>
        <Field id="expense-category" label="Categoría" required>
          <SelectNative
            id="expense-category"
            value={draft.category}
            onChange={(v) => set('category', v as ExpenseCategory)}
            options={Object.entries(EXPENSE_CATEGORY_LABEL).map(([value, label]) => ({
              value,
              label,
            }))}
          />
        </Field>
        <Field id="expense-description" label="Descripción" required>
          <input
            id="expense-description"
            className={inputCls}
            value={draft.description}
            onChange={(e) => set('description', e.target.value)}
          />
        </Field>
        <Field id="expense-date" label="Fecha" required>
          <input
            id="expense-date"
            type="date"
            className={inputCls}
            value={draft.date}
            onChange={(e) => set('date', e.target.value)}
          />
        </Field>
        <Field id="expense-amount" label="Valor" required>
          <NumberValueInput
            bare
            id="expense-amount"
            className={inputCls}
            value={draft.amount || null}
            onValueChange={(n) => set('amount', n ?? 0)}
          />
        </Field>
        <Field id="expense-worker" label="Trabajador" optional>
          <SelectNative
            id="expense-worker"
            value={draft.worker ?? ''}
            onChange={(v) => set('worker', v || null)}
            options={[
              { value: '', label: 'Ninguno' },
              ...workers.map((w) => ({ value: w.id, label: w.name })),
            ]}
          />
        </Field>
        <FacilityField
          id="expense-facility"
          value={draft.facility}
          initial={initial.facility}
          isNew={isNew}
          onChange={(v) => set('facility', v)}
        />
        {personnel && (
          <>
            <Field id="expense-period-start" label="Período desde" optional>
              <input
                id="expense-period-start"
                type="date"
                className={inputCls}
                value={draft.periodStart ?? ''}
                onChange={(e) => set('periodStart', e.target.value || null)}
              />
            </Field>
            <Field id="expense-period-end" label="Período hasta" optional>
              <input
                id="expense-period-end"
                type="date"
                className={inputCls}
                value={draft.periodEnd ?? ''}
                onChange={(e) => set('periodEnd', e.target.value || null)}
              />
            </Field>
          </>
        )}
        <Field id="expense-batch" label="Lote de producción" optional>
          <SelectNative
            id="expense-batch"
            value={draft.batch ?? ''}
            onChange={(v) => set('batch', v || null)}
            options={[{ value: '', label: 'Ninguno' }, ...links.batches]}
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Ligado a un lote, entra en su costo y cuenta al vender el lote, no como gasto del mes.
          </p>
        </Field>
      </FormGrid>
      <Field id="expense-events" label="Eventos de salud atendidos" optional>
        <select
          id="expense-events"
          multiple
          className={cn(inputCls, 'h-28 py-1')}
          value={draft.healthEvents}
          onChange={(e) =>
            set(
              'healthEvents',
              Array.from(e.target.selectedOptions).map((o) => o.value),
            )
          }
        >
          {links.events.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <p className="mt-1 text-xs text-muted-foreground">
          Si una jornada cubrió varios animales, registra el gasto una vez y elige sus eventos: se
          reparte entre ellos para su costo directo.
        </p>
      </Field>
      <Field id="expense-notes" label="Notas" optional>
        <textarea
          id="expense-notes"
          rows={2}
          className={cn(inputCls, 'h-auto py-2 resize-y')}
          value={draft.notes}
          onChange={(e) => set('notes', e.target.value)}
        />
      </Field>
    </ModalShell>
  )
}

export function ExpensesTab({
  focusId,
  onFocused,
}: { focusId?: string | null; onFocused?: () => void } = {}) {
  const { expenses, loading, create, update, remove } = useExpenses()
  const { workers } = useWorkers()
  const { payments } = usePayments()
  const { canWrite, canDelete } = useRole()
  const { facilityId } = useActiveFacility()
  const lockOf = useFacilityLock()
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<Expense | null>(null)
  const [deleting, setDeleting] = useState<Expense | null>(null)
  const [paying, setPaying] = useState<Expense | null>(null)

  // Opened from a figure of the summary: show that record's balance and payments.
  useEffect(() => {
    if (!focusId) return
    const row = expenses.find((r) => r.id === focusId)
    if (row) {
      setPaying(row)
      onFocused?.()
    }
  }, [focusId, expenses, onFocused])
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const workerName = useMemo(() => new Map(workers.map((w) => [w.id, w.name])), [workers])
  const owedOf = (e: Expense) => outstandingFor(e.amount, payments, e.id)

  const columns = useMemo(
    () => [
      col<Expense>({ key: 'date', label: 'Fecha', filter: 'daterange', value: (e) => e.date }),
      col<Expense>({
        key: 'category',
        label: 'Categoría',
        filter: 'multi',
        options: Object.keys(EXPENSE_CATEGORY_LABEL),
        optionLabels: EXPENSE_CATEGORY_LABEL,
        value: (e) => e.category,
      }),
      col<Expense>({
        key: 'description',
        label: 'Descripción',
        filter: 'text',
        value: (e) => e.description,
      }),
      col<Expense>({
        key: 'worker',
        label: 'Trabajador',
        filter: 'multi',
        value: (e) => (e.worker ? (workerName.get(e.worker) ?? '') : ''),
      }),
      col<Expense>({
        key: 'amount',
        label: 'Valor',
        filter: 'range',
        rangeDecimals: 2,
        value: (e) => e.amount,
      }),
      col<Expense>({
        key: 'owed',
        label: 'Por pagar',
        filter: 'range',
        rangeDecimals: 2,
        value: (e) => outstandingFor(e.amount, payments, e.id),
      }),
      plainCol<Expense>('notas', 'Notas'),
      plainCol<Expense>('acciones', 'Acciones', 'right'),
    ],
    [workerName, payments],
  )
  const table = useTableControls(expenses, columns, {}, { key: 'date', dir: 'desc' })
  const total = expenses.reduce((sum, e) => sum + e.amount, 0)
  const owed = expenses.reduce((sum, e) => sum + owedOf(e), 0)

  const confirmDelete = async () => {
    if (!deleting) return
    setDeleteBusy(true)
    setDeleteError(null)
    try {
      await remove(deleting.id)
      setDeleting(null)
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : String(e))
    } finally {
      setDeleteBusy(false)
    }
  }

  if (loading) return <TableSkeleton rows={5} label="Cargando gastos…" />

  return (
    <>
      <SectionCard
        className="overflow-hidden"
        title="Gastos"
        subtitle={
          expenses.length
            ? `${expenses.length} gasto(s) · ${fmtMoney(total)} · ${fmtMoney(owed)} por pagar`
            : 'Salarios, jornales, contratistas, servicios veterinarios, diagnóstico, transporte y gastos generales.'
        }
        action={
          canWrite && (
            <Button
              size="sm"
              iconLeft={<Icon name="receipt" size={14} />}
              onClick={() => setCreating(true)}
            >
              Nuevo gasto
            </Button>
          )
        }
      >
        {expenses.length === 0 ? (
          <EmptyState
            icon="receipt"
            title="Sin gastos registrados"
            description="Agrega tu primer gasto para comenzar."
          />
        ) : (
          <>
            <FilterBackdrop controls={table} />
            <DataTable>
              <DataHead>
                <ColumnHeads columns={columns} controls={table} />
              </DataHead>
              <tbody>
                {table.rows.length === 0 && (
                  <tr>
                    <td colSpan={columns.length}>
                      <EmptyState icon="search-x" title="Sin resultados" filtered />
                    </td>
                  </tr>
                )}
                {table.rows.map((e) => (
                  <DataRow key={e.id} lock={lockOf(e.facility)}>
                    <td className={tdCls}>{fmtDate(e.date)}</td>
                    <td className={tdCls}>{EXPENSE_CATEGORY_LABEL[e.category] ?? e.category}</td>
                    <td className={cn(tdCls, 'font-medium')}>
                      {e.description}
                      <DirtyIndicator isDirty={e.pending} />
                    </td>
                    <td className={tdCls}>{e.worker ? (workerName.get(e.worker) ?? '-') : '-'}</td>
                    <td className={cn(tdCls, 'text-right tabular-nums font-semibold')}>
                      {fmtMoney(e.amount)}
                    </td>
                    <td className={cn(tdCls, 'text-right')}>
                      <BalanceCell owed={owedOf(e)} settled="Pagado" onOpen={() => setPaying(e)} />
                    </td>
                    <td className={cn(tdCls, 'max-w-[16rem] truncate')}>{e.notes || '-'}</td>
                    <td className={tdCls}>
                      <RowActions
                        onEdit={
                          canWrite && !blocks(lockOf(e.facility), 'edit')
                            ? () => setEditing(e)
                            : undefined
                        }
                        onDelete={
                          canDelete && !blocks(lockOf(e.facility), 'delete')
                            ? () => setDeleting(e)
                            : undefined
                        }
                      />
                    </td>
                  </DataRow>
                ))}
              </tbody>
            </DataTable>
          </>
        )}
      </SectionCard>

      {creating && (
        <ExpenseForm
          initial={emptyDraft(facilityId)}
          title="Nuevo gasto"
          isNew
          workers={workers}
          onClose={() => setCreating(false)}
          onSave={create}
        />
      )}
      {editing && (
        <ExpenseForm
          initial={toDraft(editing)}
          title="Editar gasto"
          workers={workers}
          onClose={() => setEditing(null)}
          onSave={(d) => update(editing.id, d)}
        />
      )}
      {paying && (
        <PaymentsPanel
          target="expense"
          targetId={paying.id}
          label={`Gasto: ${paying.description}`}
          amount={paying.amount}
          facility={paying.facility}
          onClose={() => setPaying(null)}
        />
      )}
      {deleting && (
        <DeleteConfirmModal
          title="Eliminar gasto"
          question={
            <>
              ¿Seguro que quieres eliminar el gasto <strong>{deleting.description}</strong> de{' '}
              <strong>{fmtMoney(deleting.amount)}</strong>?
            </>
          }
          guidance="Úsalo solo si lo registraste por error: también quita sus pagos del flujo de caja."
          error={deleteError}
          busy={deleteBusy}
          onCancel={() => {
            setDeleting(null)
            setDeleteError(null)
          }}
          onConfirm={confirmDelete}
        />
      )}
    </>
  )
}
