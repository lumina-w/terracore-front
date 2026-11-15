import { SearchField } from '@/components/molecules/search-field'
import { ClearFiltersButton } from '@/components/molecules/module-actions'
import { ListPanel, ListPanelHeader, ListPanelTitle } from '@/components/shared/ListPanel'
import { Pagination } from '@/components/shared/Pagination'
import { usePagination } from '@/hooks/usePagination'
import { useEffect, useMemo, useState, useRef } from 'react'
import { EmptyState } from '@/components/molecules/empty-state'
import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import { ColumnHeads, DataHead, DataRow, DataTable } from '@/components/shared/DataTable'
import {
  col,
  columnSearchText,
  plainCol,
  searchRows,
  useTableControls,
} from '@/components/shared/useTableControls'
import { DeleteConfirmModal } from '@/components/molecules/delete-confirm-modal'
import { FormGrid } from '@/components/molecules/form-grid'
import { NumberValueInput } from '@/components/ui/number-input'
import { TableSkeleton } from '@/components/ui/skeleton'
import { useActiveFacility } from '@/context/facility-context'
import { useFacilityLock } from '@/hooks/useFacilityLock'
import { useExpenses, usePayments, useWorkers } from '@/hooks/useMoneyRecords'
import { useSuppliers } from '@/hooks/useFinance'
import { useExpenseLinks } from './useRecordLinks'
import { useRole } from '@/hooks/useRole'
import { blocks } from '@/lib/facilityLock'
import { cn } from '@/lib/utils'
import { FacilityField } from './FacilityField'
import { fmtDate, fmtMoney, todayISO } from './format'
import { FinancePeriodBar } from './FinancePeriodBar'
import { useFinancePeriod } from './useFinancePeriod'
import { filterByDateRange } from './summaryPeriod'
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
import { Field, ModalShell, RowActions, inputCls, tdCls } from './ui'
import { CustomSelect } from '@/components/shared/form-fields'
import { MultiSelect } from '@/components/shared/MultiSelect'
import { useToast } from '@/hooks/useToast'
import type { TabCreateProps } from './tabs'
import { ExpensesCharts } from './ExpensesCharts'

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
          <CustomSelect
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
          <CustomSelect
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
          <CustomSelect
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
        <MultiSelect
          id="expense-events"
          values={draft.healthEvents}
          options={links.events}
          placeholder="Ninguno"
          onChange={(v) => set('healthEvents', v)}
        />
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
  onFocusClosed,
  creating,
  onCreatingChange,
}: TabCreateProps & {
  focusId?: string | null
  onFocused?: () => void
  /** The record opened by `focusId` was closed: back to where it was opened from. */
  onFocusClosed?: () => void
}) {
  const { expenses, loading, create, update, remove } = useExpenses()
  const showToast = useToast()
  const { workers } = useWorkers()
  const { payments } = usePayments()
  const { canWrite, canDelete } = useRole()
  const { facilityId, facilities } = useActiveFacility()
  const { suppliers } = useSuppliers()
  const links = useExpenseLinks()
  const facilityNameOf = (id?: string | null) =>
    (id && facilities.find((f) => f.id === id)?.name) || ''
  const supplierName = useMemo(() => new Map(suppliers.map((x) => [x.id, x.name])), [suppliers])
  const batchLabel = useMemo(
    () => new Map(links.batches.map((b) => [b.value, b.label])),
    [links.batches],
  )
  const eventLabel = useMemo(
    () => new Map(links.events.map((ev) => [ev.value, ev.label])),
    [links.events],
  )
  const periodOf = (e: Expense) =>
    e.periodStart || e.periodEnd
      ? `${e.periodStart ? fmtDate(e.periodStart) : '...'} a ${e.periodEnd ? fmtDate(e.periodEnd) : '...'}`
      : ''
  const eventsOf = (e: Expense) =>
    e.healthEvents
      .map((id) => eventLabel.get(id) ?? '')
      .filter(Boolean)
      .join('; ')
  const lockOf = useFacilityLock()
  const setCreating = onCreatingChange
  const [editing, setEditing] = useState<Expense | null>(null)
  const [deleting, setDeleting] = useState<Expense | null>(null)
  const [paying, setPaying] = useState<Expense | null>(null)
  const openedByFocus = useRef(false)
  const closePaying = () => {
    setPaying(null)
    if (openedByFocus.current) {
      openedByFocus.current = false
      onFocusClosed?.()
    }
  }

  // Opened from a figure of the summary: show that record's balance and payments.
  useEffect(() => {
    if (!focusId) return
    const row = expenses.find((r) => r.id === focusId)
    if (row) {
      setPaying(row)
      openedByFocus.current = true
      onFocused?.()
    }
  }, [focusId, expenses, onFocused])
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const workerName = useMemo(() => new Map(workers.map((w) => [w.id, w.name])), [workers])
  const owedOf = (e: Expense) => outstandingFor(e.amount, payments, e.id)

  const columns = useMemo(
    () => [
      col<Expense>({ key: 'date', label: 'Fecha', filter: 'date', value: (e) => e.date }),
      col<Expense>({ key: 'period', label: 'Periodo', filter: 'text', value: periodOf }),
      col<Expense>({
        key: 'category',
        label: 'Categoría',
        filter: 'list',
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
        filter: 'list',
        value: (e) => (e.worker ? (workerName.get(e.worker) ?? '') : ''),
      }),
      col<Expense>({
        key: 'supplier',
        label: 'Proveedor',
        filter: 'list',
        value: (e) => (e.supplier ? (supplierName.get(e.supplier) ?? '') : ''),
      }),
      col<Expense>({
        key: 'batch',
        label: 'Lote',
        filter: 'list',
        value: (e) => (e.batch ? (batchLabel.get(e.batch) ?? '') : ''),
      }),
      col<Expense>({ key: 'events', label: 'Eventos de salud', filter: 'list', value: eventsOf }),
      col<Expense>({
        key: 'amount',
        label: 'Valor',
        filter: 'number',
        format: 'money',
        value: (e) => e.amount,
      }),
      col<Expense>({
        key: 'owed',
        label: 'Por pagar',
        filter: 'number',
        format: 'money',
        value: (e) => outstandingFor(e.amount, payments, e.id),
      }),
      col<Expense>({
        key: 'sede',
        label: 'Sede',
        filter: 'list',
        value: (e) => facilityNameOf(e.facility),
      }),
      plainCol<Expense>('notas', 'Notas'),
      plainCol<Expense>('acciones', 'Acciones', 'right'),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workerName, payments, supplierName, batchLabel, eventLabel, facilities],
  )
  const periodFilter = useFinancePeriod('month')
  const filteredExpenses = useMemo(
    () => filterByDateRange(expenses, (e) => e.date, periodFilter.range),
    [expenses, periodFilter.range],
  )
  const [query, setQuery] = useState('')
  const searched = useMemo(
    () => searchRows(filteredExpenses, query, columnSearchText(columns)),
    [filteredExpenses, query, columns],
  )
  const table = useTableControls(searched, columns, {}, { key: 'date', dir: 'desc' })
  const pager = usePagination(table.rows, [query, table.filters, periodFilter.range])
  const total = filteredExpenses.reduce((sum, e) => sum + e.amount, 0)
  const owed = filteredExpenses.reduce((sum, e) => sum + owedOf(e), 0)

  const confirmDelete = async () => {
    if (!deleting) return
    setDeleteBusy(true)
    setDeleteError(null)
    try {
      await remove(deleting.id)
      setDeleting(null)
      showToast(`Gasto ${deleting.description} eliminado`)
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : String(e))
    } finally {
      setDeleteBusy(false)
    }
  }

  if (loading) return <TableSkeleton rows={5} label="Cargando gastos…" />

  return (
    <div className="space-y-6">
      <FinancePeriodBar
        ariaLabel="Período de gastos"
        period={periodFilter.period}
        onPeriodChange={periodFilter.setPeriod}
        custom={periodFilter.custom}
        onCustomChange={periodFilter.setCustom}
        today={periodFilter.today}
      />
      <ExpensesCharts expenses={filteredExpenses} payments={payments} />
      <div className="space-y-3">
        <ListPanelTitle
          title="Gastos"
          subtitle={
            filteredExpenses.length
              ? `${filteredExpenses.length} gasto(s) · ${fmtMoney(total)} · ${fmtMoney(owed)} por pagar`
              : 'Salarios, jornales, contratistas, servicios veterinarios, diagnóstico, transporte y gastos generales.'
          }
        />
        <ListPanel
          toolbar={
            <ListPanelHeader>
              <SearchField
                variant="toolbar"
                placeholder="Buscar gastos…"
                aria-label="Buscar gastos"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {(query || table.isDirty) && (
                <div className="flex flex-wrap items-center gap-2">
                  <ClearFiltersButton
                    onClick={() => {
                      setQuery('')
                      table.reset()
                    }}
                  />
                </div>
              )}
            </ListPanelHeader>
          }
          footer={table.rows.length > 0 && <Pagination {...pager.props} />}
        >
          {expenses.length === 0 ? (
            <EmptyState
              icon="receipt"
              title="Sin gastos registrados"
              description="Agrega tu primer gasto para comenzar."
            />
          ) : (
            <>
              <DataTable isEmpty={table.rows.length === 0}>
                <DataHead>
                  <ColumnHeads columns={columns} controls={table} />
                </DataHead>
                <tbody>
                  {pager.rows.map((e) => (
                    <DataRow key={e.id} lock={lockOf(e.facility)}>
                      <td className={tdCls}>{fmtDate(e.date)}</td>
                      <td className={cn(tdCls, 'whitespace-nowrap')}>{periodOf(e) || '-'}</td>
                      <td className={tdCls}>{EXPENSE_CATEGORY_LABEL[e.category] ?? e.category}</td>
                      <td className={cn(tdCls, 'font-medium')}>
                        {e.description}
                        <DirtyIndicator isDirty={e.pending} />
                      </td>
                      <td className={tdCls}>
                        {e.worker ? (workerName.get(e.worker) ?? '-') : '-'}
                      </td>
                      <td className={tdCls}>
                        {(e.supplier && supplierName.get(e.supplier)) || '-'}
                      </td>
                      <td className={cn(tdCls, 'font-mono text-xs')}>
                        {(e.batch && batchLabel.get(e.batch)) || '-'}
                      </td>
                      <td className={cn(tdCls, 'max-w-[16rem] break-words')}>
                        {eventsOf(e) || '-'}
                      </td>
                      <td className={cn(tdCls, 'text-right tabular-nums font-semibold')}>
                        {fmtMoney(e.amount)}
                      </td>
                      <td className={cn(tdCls, 'text-right')}>
                        <BalanceCell
                          owed={owedOf(e)}
                          settled="Pagado"
                          onOpen={() => setPaying(e)}
                        />
                      </td>
                      <td className={tdCls}>{facilityNameOf(e.facility) || '-'}</td>
                      <td className={cn(tdCls, 'max-w-[16rem] break-words')}>{e.notes || '-'}</td>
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
        </ListPanel>
      </div>

      {creating && (
        <ExpenseForm
          initial={emptyDraft(facilityId)}
          title="Nuevo gasto"
          isNew
          workers={workers}
          onClose={() => setCreating(false)}
          onSave={async (d) => {
            await create(d)
            showToast(`Gasto ${d.description} registrado`)
          }}
        />
      )}
      {editing && (
        <ExpenseForm
          initial={toDraft(editing)}
          title="Editar gasto"
          workers={workers}
          onClose={() => setEditing(null)}
          onSave={async (d) => {
            await update(editing.id, d)
            showToast(`Gasto ${d.description} actualizado`)
          }}
        />
      )}
      {paying && (
        <PaymentsPanel
          target="expense"
          targetId={paying.id}
          label={`Gasto: ${paying.description}`}
          amount={paying.amount}
          facility={paying.facility}
          onClose={closePaying}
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
    </div>
  )
}
