import { useEffect, useMemo, useState, useRef } from 'react'
import { EmptyState } from '@/components/molecules/empty-state'
import { KpiCard, KpiDistribution, KpiEmpty } from '@/components/molecules/kpi-card'
import { ChartTooltip } from '@/components/molecules/chart-tooltip'
import { SummaryCards } from '@/components/molecules/summary-cards'
import { Icon } from '@/components/ui/icon'
import { batchMovementsDelta, useBatchMovements } from '@/hooks/useBatchMovements'
import { useLiveQuery } from 'dexie-react-hooks'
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
  QtyCell,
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
import { SearchField } from '@/components/molecules/search-field'
import { ClearFiltersButton } from '@/components/molecules/module-actions'
import { ListPanel, ListPanelHeader, ListPanelTitle } from '@/components/shared/ListPanel'
import { Pagination } from '@/components/shared/Pagination'
import { usePagination } from '@/hooks/usePagination'
import { Badge } from '@/components/ui/badge'
import { NumberValueInput } from '@/components/ui/number-input'
import { TableSkeleton } from '@/components/ui/skeleton'
import { useActiveFacility } from '@/context/facility-context'
import { useFacilityLock } from '@/hooks/useFacilityLock'
import { usePayments, useSales } from '@/hooks/useMoneyRecords'
import { useRole } from '@/hooks/useRole'
import { db } from '@/lib/db'
import { blocks } from '@/lib/facilityLock'
import { QTY_DECIMALS } from '@/lib/quantity'
import { FinancePeriodBar } from '@/features/finance/FinancePeriodBar'
import { CalcExplainer } from '@/features/finance/CalcExplainer'
import { explain } from '@/features/finance/calculationGuide'
import { useFinancePeriod } from '@/features/finance/useFinancePeriod'
import { filterByDateRange } from '@/features/finance/summaryPeriod'
import { cn } from '@/lib/utils'
import { FacilityField } from '@/features/finance/FacilityField'
import { fmtDate, fmtMoney, fmtNumber, todayISO } from '@/features/finance/format'
import {
  availableToSell,
  outstandingFor,
  paidFor,
  saleTotal,
} from '@/features/finance/moneyService'
import type { Sale, SaleDraft } from '@/features/finance/moneyTypes'
import { BalanceCell, PaymentsPanel } from '@/features/finance/PaymentsPanel'
import { Field, ModalShell, RowActions, inputCls, tdCls } from '@/features/finance/ui'
import { CustomSelect } from '@/components/shared/form-fields'
import { useToast } from '@/hooks/useToast'
import type { TabCreateProps } from '@/features/finance/tabs'
import { SalesCharts } from '@/features/finance/SalesCharts'

interface BatchOption {
  id: string
  code: string
  product: string
  unit: string
  quantity: number
  facility: string | null
}

function useBatchOptions(): BatchOption[] {
  const { facilityId } = useActiveFacility()
  const rows = useLiveQuery(
    () => db.production_batches.filter((r) => !r.deleted_at && !r.voided_at).toArray(),
    [],
  )
  return useMemo(
    () =>
      (rows ?? [])
        .filter((r) => !facilityId || String(r.facility ?? '') === facilityId)
        .map((r) => ({
          id: String(r.id),
          code: String(r.batch_code ?? r.id),
          product: String(r.product ?? r.name ?? r.product_type ?? ''),
          unit: String(r.unit ?? ''),
          quantity: Number(r.quantity ?? 0),
          facility: (r.facility as string | null) ?? null,
        }))
        .sort((a, b) => a.code.localeCompare(b.code)),
    [rows, facilityId],
  )
}

type SaleStatus = 'pagada' | 'parcial' | 'pendiente'

const SALE_STATUS_LABEL: Record<SaleStatus, string> = {
  pagada: 'Pagada',
  parcial: 'Parcial',
  pendiente: 'Pendiente',
}

const SALE_STATUS_TONE = { pagada: 'success', parcial: 'warning', pendiente: 'neutral' } as const

/** Collected in full, partly or not at all, from its payments. */
function saleStatus(owed: number, paid: number): SaleStatus {
  if (owed <= 0) return 'pagada'
  return paid > 0 ? 'parcial' : 'pendiente'
}

function emptyDraft(facilityId: string | null): SaleDraft {
  return {
    date: todayISO(),
    customer: '',
    facility: facilityId,
    batch: null,
    product: '',
    quantity: 0,
    unit: '',
    unitPrice: 0,
    notes: '',
  }
}

function toDraft(s: Sale): SaleDraft {
  const { id: _id, total: _total, createdAt: _createdAt, pending: _pending, ...draft } = s
  return draft
}

export function SaleForm({
  initial,
  editingId,
  title,
  isNew = false,
  createdAt,
  allSales,
  batches,
  onClose,
  onSave,
}: {
  initial: SaleDraft
  editingId?: string
  title: string
  isNew?: boolean
  createdAt?: string
  allSales: Sale[]
  batches: BatchOption[]
  onClose: () => void
  onSave: (draft: SaleDraft) => Promise<void>
}) {
  const [draft, setDraft] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof SaleDraft>(key: K, value: SaleDraft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }))

  const { movements } = useBatchMovements()
  const scopedBatches = useMemo(
    () =>
      draft.facility
        ? batches.filter((b) => b.facility === draft.facility || b.id === draft.batch)
        : batches,
    [batches, draft.facility, draft.batch],
  )
  const batch = scopedBatches.find((b) => b.id === draft.batch) ?? null
  // Exits and adjustments of the batch count too, as `ledger.available_quantity`.
  const available = batch
    ? availableToSell(
        batch.quantity,
        allSales,
        batch.id,
        editingId,
        batchMovementsDelta(movements, batch.id),
      )
    : null

  const pickBatch = (id: string) => {
    const picked = scopedBatches.find((b) => b.id === id)
    setDraft((d) => ({
      ...d,
      batch: id || null,
      // A batch brings its product and unit; the user can still change them.
      product: picked && !d.product ? picked.product : d.product,
      unit: picked && !d.unit ? picked.unit : d.unit,
    }))
  }

  const submit = async () => {
    if (!draft.date) return setError('La fecha es obligatoria.')
    if (!draft.product.trim()) return setError('El producto es obligatorio.')
    if (!(draft.quantity > 0)) return setError('La cantidad debe ser mayor que 0.')
    if (draft.unitPrice < 0) return setError('El precio no puede ser negativo.')
    if (available !== null && draft.quantity > available) {
      return setError(
        `El lote ${batch?.code} solo tiene ${fmtNumber(available)} disponible para vender.`,
      )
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
      icon="hand-coins"
      onClose={onClose}
      onSubmit={submit}
      saving={saving}
      error={error}
    >
      <FormGrid>
        <Field id="sale-date" label="Fecha" required>
          <input
            id="sale-date"
            type="date"
            className={inputCls}
            value={draft.date}
            onChange={(e) => set('date', e.target.value)}
          />
        </Field>
        <Field id="sale-customer" label="Cliente" optional>
          <input
            id="sale-customer"
            className={inputCls}
            value={draft.customer}
            onChange={(e) => set('customer', e.target.value)}
          />
        </Field>
        <Field id="sale-batch" label="Lote de producción" optional>
          <CustomSelect
            id="sale-batch"
            value={draft.batch ?? ''}
            onChange={pickBatch}
            options={[
              { value: '', label: 'Ninguno' },
              ...scopedBatches.map((b) => ({ value: b.id, label: `${b.code} · ${b.product}` })),
            ]}
          />
        </Field>
        <Field id="sale-product" label="Producto" required>
          <input
            id="sale-product"
            className={inputCls}
            value={draft.product}
            onChange={(e) => set('product', e.target.value)}
          />
        </Field>
        <Field id="sale-quantity" label="Cantidad" required>
          <NumberValueInput
            bare
            id="sale-quantity"
            className={inputCls}
            decimals={QTY_DECIMALS}
            value={draft.quantity || null}
            onValueChange={(n) => set('quantity', n ?? 0)}
          />
          {available !== null && (
            <p className="mt-1 text-xs text-muted-foreground" data-testid="sale-available">
              Disponible en el lote: {fmtNumber(available)} {batch?.unit}
            </p>
          )}
        </Field>
        <Field id="sale-unit" label="Unidad" optional>
          <input
            id="sale-unit"
            className={inputCls}
            value={draft.unit}
            onChange={(e) => set('unit', e.target.value)}
          />
        </Field>
        <Field id="sale-price" label="Precio unitario" required>
          <NumberValueInput
            bare
            id="sale-price"
            className={inputCls}
            value={draft.unitPrice || null}
            onValueChange={(n) => set('unitPrice', n ?? 0)}
          />
        </Field>
        <Field id="sale-total" label="Total">
          <input
            id="sale-total"
            disabled
            className={inputCls}
            value={fmtMoney(saleTotal(draft.quantity, draft.unitPrice))}
          />
        </Field>
        <FacilityField
          id="sale-facility"
          value={draft.facility}
          initial={initial.facility}
          isNew={isNew}
          onChange={(v) => set('facility', v)}
        />
        <Field id="sale-created-at" label="Fecha de creación">
          <CreatedAtValue id="sale-created-at" createdAt={createdAt} className={inputCls} />
        </Field>
        <Field id="sale-notes" label="Notas" optional>
          <NotesInput
            id="sale-notes"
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

export function SalesTab({
  focusId,
  onFocused,
  onFocusClosed,
  newSaleBatch,
  newSaleQuantity,
  newSaleDate,
  onNewSaleOpened,
  creating,
  onCreatingChange,
}: TabCreateProps & {
  focusId?: string | null
  onFocused?: () => void
  /** The record opened by `focusId` was closed: back to where it was opened from. */
  onFocusClosed?: () => void
  /** A batch whose "Registrar salida > Venta" led here: open a new sale of it. */
  newSaleBatch?: string | null
  /** Quantity and date already given in that "Registrar salida". */
  newSaleQuantity?: string | null
  newSaleDate?: string | null
  onNewSaleOpened?: () => void
}) {
  const { sales, allSales, loading, create, update, remove } = useSales()
  const showToast = useToast()
  const { payments } = usePayments()
  const batches = useBatchOptions()
  const { canWrite, canDelete } = useRole()
  const { facilityId, facilities } = useActiveFacility()
  const facilityNameOf = (id?: string | null) =>
    (id && facilities.find((f) => f.id === id)?.name) || ''
  const lockOf = useFacilityLock()
  const setCreating = onCreatingChange
  const [preset, setPreset] = useState<{
    batch: string
    quantity: number | null
    date: string | null
  } | null>(null)
  const [editing, setEditing] = useState<Sale | null>(null)
  const [deleting, setDeleting] = useState<Sale | null>(null)
  const [paying, setPaying] = useState<Sale | null>(null)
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
    const row = sales.find((r) => r.id === focusId)
    if (row) {
      setPaying(row)
      openedByFocus.current = true
      onFocused?.()
    }
  }, [focusId, sales, onFocused])
  useEffect(() => {
    if (!newSaleBatch || !batches.some((b) => b.id === newSaleBatch)) return
    const quantity = Number(newSaleQuantity)
    setPreset({
      batch: newSaleBatch,
      quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : null,
      date: newSaleDate && /^\d{4}-\d{2}-\d{2}$/.test(newSaleDate) ? newSaleDate : null,
    })
    setCreating(true)
    onNewSaleOpened?.()
  }, [newSaleBatch, newSaleQuantity, newSaleDate, batches, onNewSaleOpened, setCreating])
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const batchCode = useMemo(() => new Map(batches.map((b) => [b.id, b.code])), [batches])
  const owedOf = (s: Sale) => outstandingFor(s.total, payments, s.id)
  const statusOf = (s: Sale) => saleStatus(owedOf(s), paidFor(payments, s.id))

  const columns = useMemo(
    () => [
      col<Sale>({ key: 'date', label: 'Fecha de la venta', filter: 'date', value: (s) => s.date }),
      col<Sale>({
        key: 'product',
        label: 'Producto vendido',
        filter: 'list',
        value: (s) => s.product,
      }),
      col<Sale>({ key: 'customer', label: 'Cliente', filter: 'list', value: (s) => s.customer }),
      col<Sale>({
        key: 'batch',
        label: 'Lote de producción',
        filter: 'list',
        value: (s) => (s.batch ? (batchCode.get(s.batch) ?? '') : ''),
      }),
      col<Sale>({
        key: 'quantity',
        label: 'Cantidad vendida',
        filter: 'number',
        rangeDecimals: QTY_DECIMALS,
        value: (s) => s.quantity,
      }),
      col<Sale>({
        key: 'price',
        label: 'Precio unitario',
        filter: 'number',
        format: 'money',
        value: (s) => s.unitPrice,
      }),
      col<Sale>({
        key: 'total',
        label: 'Total de la venta',
        filter: 'number',
        format: 'money',
        value: (s) => s.total,
      }),
      col<Sale>({
        key: 'owed',
        label: 'Saldo por cobrar',
        filter: 'number',
        format: 'money',
        value: (s) => outstandingFor(s.total, payments, s.id),
      }),
      col<Sale>({
        key: 'status',
        label: 'Estado de cobro',
        filter: 'list',
        options: Object.keys(SALE_STATUS_LABEL),
        optionLabels: SALE_STATUS_LABEL,
        value: (s) => saleStatus(outstandingFor(s.total, payments, s.id), paidFor(payments, s.id)),
      }),
      col<Sale>({
        key: 'sede',
        label: 'Sede',
        filter: 'list',
        value: (s) => facilityNameOf(s.facility),
      }),
      col<Sale>({
        key: 'createdAt',
        label: 'Fecha de creación',
        filter: 'date',
        value: (s) => s.createdAt,
      }),
      notesCol<Sale>('notas', (r) => r.notes, 'Notas de la venta'),
      plainCol<Sale>('acciones', 'Acciones', 'right'),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [batchCode, payments, facilities],
  )
  const periodFilter = useFinancePeriod('month')
  const filteredSales = useMemo(
    () => filterByDateRange(sales, (s) => s.date, periodFilter.range),
    [sales, periodFilter.range],
  )
  const [query, setQuery] = useState('')
  const searched = useMemo(
    () => searchRows(filteredSales, query, columnSearchText(columns)),
    [filteredSales, query, columns],
  )
  const table = useTableControls(searched, columns, {}, { key: 'date', dir: 'desc' })
  const pager = usePagination(table.rows, [query, table.filters, periodFilter.range])

  const total = filteredSales.reduce((sum, s) => sum + s.total, 0)
  const owed = filteredSales.reduce((sum, s) => sum + owedOf(s), 0)
  const collected = Math.max(0, total - owed)
  const pendingCount = filteredSales.filter((s) => owedOf(s) > 0).length
  const paidCount = filteredSales.length - pendingCount
  const salesByProduct = useMemo(() => {
    const byProduct = new Map<string, number>()
    for (const s of filteredSales) {
      const label = s.product || 'Sin producto'
      byProduct.set(label, (byProduct.get(label) ?? 0) + s.total)
    }
    return [...byProduct.entries()].sort(([, a], [, b]) => b - a)
  }, [filteredSales])
  const owedByProduct = useMemo(() => {
    const byProduct = new Map<string, number>()
    for (const s of filteredSales) {
      const pending = owedOf(s)
      if (pending <= 0) continue
      const label = s.product || 'Sin producto'
      byProduct.set(label, (byProduct.get(label) ?? 0) + pending)
    }
    return [...byProduct.entries()].sort(([, a], [, b]) => b - a)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredSales, payments])
  const saleRows = (rows: Sale[], amount: (sale: Sale) => number = (sale) => sale.total) =>
    rows.slice(0, 6).map((sale) => ({
      label: sale.customer || 'Cliente sin registrar',
      value: `${fmtDate(sale.date)} · ${sale.quantity} ${sale.unit} · ${fmtMoney(amount(sale))}`,
    }))

  const confirmDelete = async () => {
    if (!deleting) return
    setDeleteBusy(true)
    setDeleteError(null)
    try {
      await remove(deleting.id)
      setDeleting(null)
      showToast(`Venta de ${deleting.product} eliminada`)
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : String(e))
    } finally {
      setDeleteBusy(false)
    }
  }

  if (loading) return <TableSkeleton rows={5} label="Cargando ventas…" />

  const { suffix, inPeriod } = periodFilter

  return (
    <div className="space-y-6">
      <FinancePeriodBar ariaLabel="Período de ventas" {...periodFilter.barProps} />
      <SummaryCards columns={3}>
        {(openCards) => (
          <>
            <KpiCard
              label={`Total vendido ${suffix}`}
              value={fmtMoney(total)}
              sub={
                filteredSales.length
                  ? `${filteredSales.length} venta(s) ${inPeriod}`
                  : `Sin ventas ${inPeriod}`
              }
              icon={<Icon name="hand-coins" size={20} />}
              status={{ kind: 'good', count: total }}
            >
              <KpiDistribution
                open={openCards}
                label="Ventas por producto"
                max={4}
                empty={<KpiEmpty>Ninguna venta registrada {inPeriod}</KpiEmpty>}
                items={salesByProduct.map(([product, amount]) => ({
                  key: product,
                  label: product,
                  count: fmtMoney(amount),
                  value: amount,
                  icon: <Icon name="package" size={15} />,
                  chipClass: 'bg-success-100 text-success-foreground',
                  barClass: 'bg-success',
                  tooltip: (
                    <ChartTooltip
                      title={`Ventas de ${product}`}
                      rows={saleRows(
                        filteredSales
                          .filter((sale) => (sale.product || 'Sin producto') === product)
                          .sort((a, b) => b.total - a.total),
                      )}
                    />
                  ),
                }))}
              />
              <CalcExplainer items={[explain('ventas-total', 'semilla')]} />
            </KpiCard>
            <KpiCard
              label={`Cobrado ${suffix}`}
              value={fmtMoney(collected)}
              sub={
                total > 0
                  ? `${Math.round((collected / total) * 100)}% del total vendido`
                  : `Sin ventas ${inPeriod}`
              }
              icon={<Icon name="circle-check" size={20} />}
              status={{ kind: 'info', count: collected }}
            >
              <KpiDistribution
                open={openCards}
                label="Estado de cobro"
                empty={<KpiEmpty>Ninguna venta registrada {inPeriod}</KpiEmpty>}
                items={[
                  {
                    key: 'collected',
                    label: `Cobrado (${paidCount})`,
                    count: fmtMoney(collected),
                    value: collected,
                    icon: <Icon name="circle-check" size={15} />,
                    chipClass: 'bg-success-100 text-success-foreground',
                    barClass: 'bg-success',
                    tooltip: (
                      <ChartTooltip
                        title="Ventas cobradas"
                        rows={saleRows(filteredSales.filter((sale) => owedOf(sale) === 0))}
                      />
                    ),
                  },
                  {
                    key: 'owed',
                    label: `Por cobrar (${pendingCount})`,
                    count: fmtMoney(owed),
                    value: owed,
                    icon: <Icon name="clock" size={15} />,
                    chipClass: 'bg-warning-100 text-warning-foreground',
                    barClass: 'bg-warning',
                    tooltip: (
                      <ChartTooltip
                        title="Ventas con saldo pendiente"
                        rows={saleRows(
                          filteredSales.filter((sale) => owedOf(sale) > 0),
                          (sale) => owedOf(sale),
                        )}
                      />
                    ),
                  },
                ]}
              />
              <CalcExplainer items={[explain('ventas-cobrado', 'semilla')]} />
            </KpiCard>
            <KpiCard
              label={`Por cobrar ${suffix}`}
              value={fmtMoney(owed)}
              sub={
                pendingCount > 0 ? `${pendingCount} venta(s) con saldo pendiente` : 'Todo cobrado'
              }
              icon={<Icon name="clock" size={20} />}
              status={{ kind: 'warn', count: owed }}
            >
              <KpiDistribution
                open={openCards}
                label="Pendiente por producto"
                max={4}
                empty={<KpiEmpty>Ninguna venta con saldo pendiente</KpiEmpty>}
                items={owedByProduct.map(([product, amount]) => ({
                  key: product,
                  label: product,
                  count: fmtMoney(amount),
                  value: amount,
                  icon: <Icon name="clock" size={15} />,
                  chipClass: 'bg-warning-100 text-warning-foreground',
                  barClass: 'bg-warning',
                  tooltip: (
                    <ChartTooltip
                      title={`Saldos pendientes de ${product}`}
                      rows={saleRows(
                        filteredSales
                          .filter(
                            (sale) =>
                              (sale.product || 'Sin producto') === product && owedOf(sale) > 0,
                          )
                          .sort((a, b) => owedOf(b) - owedOf(a)),
                        (sale) => owedOf(sale),
                      )}
                    />
                  ),
                }))}
              />
              <CalcExplainer items={[explain('ventas-por-cobrar', 'semilla')]} />
            </KpiCard>
          </>
        )}
      </SummaryCards>
      <SalesCharts
        sales={filteredSales}
        payments={payments}
        period={periodFilter.period}
        custom={periodFilter.custom}
        range={periodFilter.range}
      />
      <div className="space-y-3">
        <ListPanelTitle
          title={`Ventas ${suffix}`}
          subtitle={
            filteredSales.length
              ? `${filteredSales.length} venta(s) ${inPeriod} · ${fmtMoney(total)} vendidos · ${fmtMoney(owed)} por cobrar`
              : `Sin ventas ${inPeriod}. Lo que vendes, a su precio real. Una venta de un lote descuenta lo que el lote tiene disponible.`
          }
        />
        <ListPanel
          toolbar={
            <ListPanelHeader>
              <SearchField
                variant="toolbar"
                placeholder="Buscar ventas…"
                aria-label="Buscar ventas"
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
          {filteredSales.length === 0 ? (
            <EmptyState
              icon="hand-coins"
              title={`Sin ventas ${inPeriod}`}
              description={
                sales.length === 0
                  ? 'Agrega tu primera venta para comenzar.'
                  : 'No hay ventas registradas para el período seleccionado.'
              }
            />
          ) : (
            <>
              <DataTable isEmpty={table.rows.length === 0}>
                <DataHead>
                  <ColumnHeads columns={columns} controls={table} />
                </DataHead>
                <tbody>
                  {pager.rows.map((s) => (
                    <DataRow key={s.id} lock={lockOf(s.facility)}>
                      <DateCell value={fmtDate(s.date)} className="text-foreground" />
                      <td className={cn(tdCls, 'font-medium')}>
                        {s.product}
                        <DirtyIndicator isDirty={s.pending} />
                      </td>
                      <td className={tdCls}>{s.customer || '-'}</td>
                      <td className={cn(tdCls, 'font-mono text-xs text-muted-foreground')}>
                        {s.batch ? (batchCode.get(s.batch) ?? '-') : '-'}
                      </td>
                      <QtyCell
                        value={fmtNumber(s.quantity)}
                        unit={s.unit}
                        className="font-normal"
                      />
                      <MoneyCell value={fmtMoney(s.unitPrice)} tone="income" />
                      <MoneyCell value={fmtMoney(s.total)} tone="income" />
                      <td className={cn(tdCls, 'text-right')}>
                        <BalanceCell
                          owed={owedOf(s)}
                          settled="Cobrada"
                          onOpen={() => setPaying(s)}
                        />
                      </td>
                      <td className={tdCls}>
                        <Badge tone={SALE_STATUS_TONE[statusOf(s)]}>
                          {SALE_STATUS_LABEL[statusOf(s)]}
                        </Badge>
                      </td>
                      <td className={tdCls}>{facilityNameOf(s.facility) || '-'}</td>
                      <CreatedAtCell value={s.createdAt} />
                      <NoteCell note={s.notes || null} maxWidthClass="max-w-[16rem]" />
                      <td className={tdCls}>
                        <RowActions
                          onEdit={
                            canWrite && !blocks(lockOf(s.facility), 'edit')
                              ? () => setEditing(s)
                              : undefined
                          }
                          onDelete={
                            canDelete && !blocks(lockOf(s.facility), 'delete')
                              ? () => setDeleting(s)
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
        <SaleForm
          initial={(() => {
            const draft = emptyDraft(facilityId)
            const b = preset ? batches.find((x) => x.id === preset.batch) : undefined
            if (!b) return draft
            return {
              ...draft,
              batch: b.id,
              product: b.product,
              unit: b.unit,
              quantity: preset?.quantity ?? draft.quantity,
              date: preset?.date ?? draft.date,
            }
          })()}
          title="Nueva venta"
          isNew
          createdAt={undefined}
          allSales={allSales}
          batches={batches}
          onClose={() => {
            setCreating(false)
            setPreset(null)
          }}
          onSave={async (d) => {
            await create(d)
            showToast(`Venta de ${d.product} registrada`)
          }}
        />
      )}
      {editing && (
        <SaleForm
          initial={toDraft(editing)}
          editingId={editing.id}
          title="Editar venta"
          createdAt={editing.createdAt}
          allSales={allSales}
          batches={batches}
          onClose={() => setEditing(null)}
          onSave={async (d) => {
            await update(editing.id, d)
            showToast(`Venta de ${d.product} actualizada`)
          }}
        />
      )}
      {paying && (
        <PaymentsPanel
          target="sale"
          targetId={paying.id}
          label={`Venta: ${paying.product}`}
          amount={paying.total}
          facility={paying.facility}
          onClose={closePaying}
        />
      )}
      {deleting && (
        <DeleteConfirmModal
          title="Eliminar venta"
          question={
            <>
              ¿Seguro que quieres eliminar la venta de <strong>{deleting.product}</strong> por{' '}
              <strong>{fmtMoney(deleting.total)}</strong>?
            </>
          }
          guidance="Úsalo solo si la registraste por error: también quita sus cobros, su ingreso y lo que descontó del lote."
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
