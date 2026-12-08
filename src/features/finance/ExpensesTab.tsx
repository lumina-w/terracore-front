import { SearchField } from '@/components/molecules/search-field'
import { ClearFiltersButton } from '@/components/molecules/module-actions'
import { ListPanel, ListPanelHeader, ListPanelTitle } from '@/components/shared/ListPanel'
import { Pagination } from '@/components/shared/Pagination'
import { usePagination } from '@/hooks/usePagination'
import { useEffect, useMemo, useState, useRef } from 'react'
import { EmptyState } from '@/components/molecules/empty-state'
import { KpiCard, KpiDistribution, KpiEmpty } from '@/components/molecules/kpi-card'
import { ChartTooltip } from '@/components/molecules/chart-tooltip'
import { SummaryCards } from '@/components/molecules/summary-cards'
import { Icon } from '@/components/ui/icon'
import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import {
  ColumnHeads,
  CreatedAtCell,
  DataHead,
  DataRow,
  DataTable,
  DateCell,
  MoneyCell,
  NoteCell,
} from '@/components/shared/DataTable'
import {
  col,
  columnSearchText,
  notesCol,
  plainCol,
  searchRows,
  useTableControls,
} from '@/components/shared/useTableControls'
import { DeleteConfirmModal } from '@/components/molecules/delete-confirm-modal'
import { FormGrid } from '@/components/molecules/form-grid'
import { NotesInput } from '@/components/molecules/form-modal'
import { CreatedAtValue } from '@/components/molecules/created-at-field'
import { NumberValueInput } from '@/components/ui/number-input'
import { TableSkeleton } from '@/components/ui/skeleton'
import { useActiveFacility } from '@/context/facility-context'
import { useFacilityLock } from '@/hooks/useFacilityLock'
import { useExpenses, usePayments, useWorkLogs, useWorkers } from '@/hooks/useMoneyRecords'
import { useUsuarios } from '@/hooks/useUsuarios'
import {
  mergeWorkEntries,
  useModuleWorkHours,
  validateWorkerEligibility,
} from '@/features/finance/personnelHours'
import { useSuppliers } from '@/hooks/useFinance'
import { useExpenseLinks } from '@/features/finance/useRecordLinks'
import { useRole } from '@/hooks/useRole'
import { blocks } from '@/lib/facilityLock'
import { cn } from '@/lib/utils'
import { FacilityField } from '@/features/finance/FacilityField'
import { fmtDate, fmtMoney, todayISO } from '@/features/finance/format'
import { FinancePeriodBar } from '@/features/finance/FinancePeriodBar'
import { CalcExplainer } from '@/features/finance/CalcExplainer'
import { explain } from '@/features/finance/calculationGuide'
import { useFinancePeriod } from '@/features/finance/useFinancePeriod'
import { filterByDateRange } from '@/features/finance/summaryPeriod'
import { outstandingFor } from '@/features/finance/moneyService'
import {
  EXPENSE_CATEGORY_LABEL,
  PERSONNEL_CATEGORIES,
  type Expense,
  type ExpenseCategory,
  type ExpenseDraft,
  type Worker,
} from '@/features/finance/moneyTypes'
import { BalanceCell, PaymentsPanel } from '@/features/finance/PaymentsPanel'
import { Field, ModalShell, RowActions, inputCls, tdCls } from '@/features/finance/ui'
import { CustomSelect } from '@/components/shared/form-fields'
import { MultiSelect } from '@/components/shared/MultiSelect'
import { useToast } from '@/hooks/useToast'
import type { TabCreateProps } from '@/features/finance/tabs'
import type { FinancePlanLevel } from '@/features/finance/types'
import { ExpensesCharts } from '@/features/finance/ExpensesCharts'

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
  const { id: _id, createdAt: _createdAt, pending: _pending, ...draft } = e
  return draft
}

export function ExpenseForm({
  initial,
  title,
  isNew = false,
  createdAt,
  workers,
  onClose,
  onSave,
}: {
  initial: ExpenseDraft
  title: string
  isNew?: boolean
  createdAt?: string
  workers: Worker[]
  onClose: () => void
  onSave: (draft: ExpenseDraft) => Promise<void>
}) {
  const [draft, setDraft] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const links = useExpenseLinks(draft.facility)
  const { usuarios } = useUsuarios()
  const { workLogs } = useWorkLogs()
  const moduleWorkEntries = useModuleWorkHours()
  const workEntries = useMemo(
    () => mergeWorkEntries(moduleWorkEntries, workLogs, workers),
    [moduleWorkEntries, workLogs, workers],
  )
  const eligibleWorkers = useMemo(() => workers.filter((w) => Boolean(w.user)), [workers])
  const set = <K extends keyof ExpenseDraft>(key: K, value: ExpenseDraft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }))
  const personnel = PERSONNEL_CATEGORIES.includes(draft.category)

  const submit = async () => {
    if (!draft.description.trim()) return setError('La descripción es obligatoria.')
    if (!draft.date) return setError('La fecha es obligatoria.')
    if (!(draft.amount > 0)) return setError('El valor debe ser mayor que 0.')
    if (personnel && !draft.worker) {
      return setError('Para un gasto de personal debes seleccionar el trabajador.')
    }
    if (draft.worker) {
      const check = validateWorkerEligibility(
        draft.worker,
        workers,
        usuarios,
        workEntries,
        draft.facility,
      )
      if (!check.ok) return setError(check.reason)
    }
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
        <Field id="expense-worker" label="Trabajador" required={personnel} optional={!personnel}>
          <CustomSelect
            id="expense-worker"
            value={draft.worker ?? ''}
            onChange={(v) => set('worker', v || null)}
            options={[
              { value: '', label: 'Ninguno' },
              ...eligibleWorkers.map((w) => ({ value: w.id, label: w.name })),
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
        <Field id="expense-created-at" label="Fecha de creación">
          <CreatedAtValue id="expense-created-at" createdAt={createdAt} className={inputCls} />
        </Field>
        <Field id="expense-notes" label="Notas" optional>
          <NotesInput
            id="expense-notes"
            rows={2}
            className={inputCls}
            value={draft.notes}
            onChange={(e) => set('notes', e.target.value)}
          />
        </Field>
      </FormGrid>
    </ModalShell>
  )
}

export function ExpensesTab({
  planLevel = 'profesional',
  focusId,
  onFocused,
  onFocusClosed,
  creating,
  onCreatingChange,
}: TabCreateProps & {
  planLevel?: FinancePlanLevel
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
      col<Expense>({ key: 'date', label: 'Fecha del gasto', filter: 'date', value: (e) => e.date }),
      col<Expense>({
        key: 'period',
        label: 'Periodo',
        filter: 'date',
        value: (e) => e.periodStart ?? e.periodEnd ?? '',
      }),
      col<Expense>({
        key: 'category',
        label: 'Categoría del gasto',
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
      ...(planLevel === 'semilla'
        ? []
        : [
            col<Expense>({
              key: 'supplier',
              label: 'Proveedor',
              filter: 'list',
              value: (e) => (e.supplier ? (supplierName.get(e.supplier) ?? '') : ''),
            }),
          ]),
      col<Expense>({
        key: 'batch',
        label: 'Lote de producción',
        filter: 'list',
        value: (e) => (e.batch ? (batchLabel.get(e.batch) ?? '') : ''),
      }),
      col<Expense>({ key: 'events', label: 'Eventos de salud', filter: 'list', value: eventsOf }),
      col<Expense>({
        key: 'amount',
        label: 'Valor del gasto',
        filter: 'number',
        format: 'money',
        value: (e) => e.amount,
      }),
      col<Expense>({
        key: 'owed',
        label: 'Saldo por pagar',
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
      col<Expense>({
        key: 'createdAt',
        label: 'Fecha de creación',
        filter: 'date',
        value: (e) => e.createdAt,
      }),
      notesCol<Expense>('notas', (r) => r.notes, 'Notas del gasto'),
      plainCol<Expense>('acciones', 'Acciones', 'right'),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workerName, payments, supplierName, batchLabel, eventLabel, facilities, planLevel],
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
  const paid = Math.max(0, total - owed)
  const pendingCount = filteredExpenses.filter((e) => owedOf(e) > 0).length
  const paidCount = filteredExpenses.length - pendingCount
  const expensesByCategory = useMemo(() => {
    const byCategory = new Map<string, number>()
    for (const e of filteredExpenses) {
      const label = EXPENSE_CATEGORY_LABEL[e.category] ?? e.category
      byCategory.set(label, (byCategory.get(label) ?? 0) + e.amount)
    }
    return [...byCategory.entries()].sort(([, a], [, b]) => b - a)
  }, [filteredExpenses])
  const owedByCategory = useMemo(() => {
    const byCategory = new Map<string, number>()
    for (const e of filteredExpenses) {
      const pending = owedOf(e)
      if (pending <= 0) continue
      const label = EXPENSE_CATEGORY_LABEL[e.category] ?? e.category
      byCategory.set(label, (byCategory.get(label) ?? 0) + pending)
    }
    return [...byCategory.entries()].sort(([, a], [, b]) => b - a)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredExpenses, payments])
  const expenseRows = (rows: Expense[], amount: (expense: Expense) => number = (e) => e.amount) =>
    rows.slice(0, 6).map((expense) => ({
      label: expense.description || EXPENSE_CATEGORY_LABEL[expense.category] || 'Gasto',
      value: `${fmtDate(expense.date)} · ${supplierName.get(expense.supplier ?? '') || workerName.get(expense.worker ?? '') || 'Sin tercero'} · ${fmtMoney(amount(expense))}`,
    }))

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

  const { suffix, inPeriod } = periodFilter

  return (
    <div className="space-y-6">
      <FinancePeriodBar ariaLabel="Período de gastos" {...periodFilter.barProps} />
      <SummaryCards columns={3}>
        {(openCards) => (
          <>
            <KpiCard
              label={`Total gastado ${suffix}`}
              value={fmtMoney(total)}
              sub={
                filteredExpenses.length
                  ? `${filteredExpenses.length} gasto(s) ${inPeriod}`
                  : `Sin gastos ${inPeriod}`
              }
              icon={<Icon name="receipt" size={20} />}
              status={{ kind: 'alert', count: total }}
            >
              <KpiDistribution
                open={openCards}
                label="Por categoría"
                max={4}
                empty={<KpiEmpty>Ningún gasto registrado {inPeriod}</KpiEmpty>}
                items={expensesByCategory.map(([category, amount]) => ({
                  key: category,
                  label: category,
                  count: fmtMoney(amount),
                  value: amount,
                  icon: <Icon name="receipt" size={15} />,
                  chipClass: 'bg-destructive-100 text-destructive-900',
                  barClass: 'bg-destructive',
                  tooltip: (
                    <ChartTooltip
                      title={`Registros: ${category}`}
                      rows={expenseRows(
                        filteredExpenses
                          .filter(
                            (expense) =>
                              (EXPENSE_CATEGORY_LABEL[expense.category] ?? expense.category) ===
                              category,
                          )
                          .sort((a, b) => b.amount - a.amount),
                      )}
                    />
                  ),
                }))}
              />
              <CalcExplainer items={[explain('gastos-tab-total', 'semilla')]} />
            </KpiCard>
            <KpiCard
              label={`Pagado ${suffix}`}
              value={fmtMoney(paid)}
              sub={
                total > 0
                  ? `${Math.round((paid / total) * 100)}% del total gastado`
                  : `Sin gastos ${inPeriod}`
              }
              icon={<Icon name="circle-check" size={20} />}
              status={{ kind: 'info', count: paid }}
            >
              <KpiDistribution
                open={openCards}
                label="Estado de pago"
                empty={<KpiEmpty>Ningún gasto registrado {inPeriod}</KpiEmpty>}
                items={[
                  {
                    key: 'paid',
                    label: `Pagado (${paidCount})`,
                    count: fmtMoney(paid),
                    value: paid,
                    icon: <Icon name="circle-check" size={15} />,
                    chipClass: 'bg-success-100 text-success-foreground',
                    barClass: 'bg-success',
                    tooltip: (
                      <ChartTooltip
                        title="Gastos pagados"
                        rows={expenseRows(
                          filteredExpenses.filter((expense) => owedOf(expense) === 0),
                          (expense) => expense.amount - owedOf(expense),
                        )}
                      />
                    ),
                  },
                  {
                    key: 'owed',
                    label: `Por pagar (${pendingCount})`,
                    count: fmtMoney(owed),
                    value: owed,
                    icon: <Icon name="clock" size={15} />,
                    chipClass: 'bg-warning-100 text-warning-foreground',
                    barClass: 'bg-warning',
                    tooltip: (
                      <ChartTooltip
                        title="Gastos con saldo pendiente"
                        rows={expenseRows(
                          filteredExpenses.filter((expense) => owedOf(expense) > 0),
                          (expense) => owedOf(expense),
                        )}
                      />
                    ),
                  },
                ]}
              />
              <CalcExplainer items={[explain('gastos-tab-pagado', 'semilla')]} />
            </KpiCard>
            <KpiCard
              label={`Por pagar ${suffix}`}
              value={fmtMoney(owed)}
              sub={
                pendingCount > 0 ? `${pendingCount} gasto(s) con saldo pendiente` : 'Todo al día'
              }
              icon={<Icon name="clock" size={20} />}
              status={{ kind: 'warn', count: owed }}
            >
              <KpiDistribution
                open={openCards}
                label="Pendiente por categoría"
                max={4}
                empty={<KpiEmpty>Ningún gasto con saldo pendiente</KpiEmpty>}
                items={owedByCategory.map(([category, amount]) => ({
                  key: category,
                  label: category,
                  count: fmtMoney(amount),
                  value: amount,
                  icon: <Icon name="clock" size={15} />,
                  chipClass: 'bg-warning-100 text-warning-foreground',
                  barClass: 'bg-warning',
                  tooltip: (
                    <ChartTooltip
                      title={`Saldos pendientes: ${category}`}
                      rows={expenseRows(
                        filteredExpenses
                          .filter(
                            (expense) =>
                              (EXPENSE_CATEGORY_LABEL[expense.category] ?? expense.category) ===
                                category && owedOf(expense) > 0,
                          )
                          .sort((a, b) => owedOf(b) - owedOf(a)),
                        (expense) => owedOf(expense),
                      )}
                    />
                  ),
                }))}
              />
              <CalcExplainer items={[explain('gastos-tab-por-pagar', 'semilla')]} />
            </KpiCard>
          </>
        )}
      </SummaryCards>
      <ExpensesCharts
        expenses={filteredExpenses}
        payments={payments}
        period={periodFilter.period}
        custom={periodFilter.custom}
        range={periodFilter.range}
      />
      <div className="space-y-3">
        <ListPanelTitle
          title={`Gastos registrados ${suffix}`}
          subtitle={
            filteredExpenses.length
              ? `${filteredExpenses.length} gasto(s) ${inPeriod} · ${fmtMoney(total)} · ${fmtMoney(owed)} por pagar`
              : `Sin gastos registrados ${inPeriod}. Salarios, jornales, contratistas, servicios veterinarios, diagnóstico, transporte y gastos generales.`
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
          {filteredExpenses.length === 0 ? (
            <EmptyState
              icon="receipt"
              title={`Sin gastos registrados ${inPeriod}`}
              description={
                expenses.length === 0
                  ? 'Agrega tu primer gasto registrado para comenzar.'
                  : 'No hay gastos registrados para el período seleccionado.'
              }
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
                      <DateCell value={fmtDate(e.date)} className="text-foreground" />
                      <td className={cn(tdCls, 'whitespace-nowrap')}>{periodOf(e) || '-'}</td>
                      <td className={tdCls}>{EXPENSE_CATEGORY_LABEL[e.category] ?? e.category}</td>
                      <td className={cn(tdCls, 'font-medium')}>
                        {e.description}
                        <DirtyIndicator isDirty={e.pending} />
                      </td>
                      <td className={tdCls}>
                        {e.worker ? (workerName.get(e.worker) ?? '-') : '-'}
                      </td>
                      {planLevel !== 'semilla' && (
                        <td className={tdCls}>
                          {(e.supplier && supplierName.get(e.supplier)) || '-'}
                        </td>
                      )}
                      <td className={cn(tdCls, 'font-mono text-xs text-muted-foreground')}>
                        {(e.batch && batchLabel.get(e.batch)) || '-'}
                      </td>
                      <td className={cn(tdCls, 'max-w-[16rem] break-words')}>
                        {eventsOf(e) || '-'}
                      </td>
                      <MoneyCell value={fmtMoney(e.amount)} tone="expense" />
                      <td className={cn(tdCls, 'text-right')}>
                        <BalanceCell
                          owed={owedOf(e)}
                          settled="Pagado"
                          onOpen={() => setPaying(e)}
                        />
                      </td>
                      <td className={tdCls}>{facilityNameOf(e.facility) || '-'}</td>
                      <CreatedAtCell value={e.createdAt} />
                      <NoteCell note={e.notes || null} maxWidthClass="max-w-[16rem]" />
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
          createdAt={undefined}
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
          createdAt={editing.createdAt}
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
