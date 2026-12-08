import { SearchField } from '@/components/molecules/search-field'
import { ClearFiltersButton } from '@/components/molecules/module-actions'
import { ListPanel, ListPanelHeader, ListPanelTitle } from '@/components/shared/ListPanel'
import { Pagination } from '@/components/shared/Pagination'
import { usePagination } from '@/hooks/usePagination'
import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import { EmptyState } from '@/components/molecules/empty-state'
import {
  ColumnHeads,
  CreatedAtCell,
  DataHead,
  DataRow,
  DataTable,
  DateCell,
  IdCell,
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
import { TableSkeleton } from '@/components/ui/skeleton'
import { useFacilityLock } from '@/hooks/useFacilityLock'
import { blocks } from '@/lib/facilityLock'
import { FormGrid } from '@/components/molecules/form-grid'
import { NotesInput } from '@/components/molecules/form-modal'
import { CreatedAtValue } from '@/components/molecules/created-at-field'
import { QTY_DECIMALS } from '@/lib/quantity'
import { isMissing, requiredMessage } from '@/lib/requiredFields'
import { NumberValueInput } from '@/components/ui/number-input'
import { useEffect, useMemo, useState, useRef } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { cn } from '@/lib/utils'
import { Badge, type BadgeProps } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { useActiveFacility } from '@/context/facility-context'
import { scopedToFacility } from '@/features/facilities/facilitiesService'
import { FinancePeriodBar } from '@/features/finance/FinancePeriodBar'
import { KpiCard, KpiDistribution, KpiEmpty } from '@/components/molecules/kpi-card'
import { ChartTooltip } from '@/components/molecules/chart-tooltip'
import { SummaryCards } from '@/components/molecules/summary-cards'
import { useFinancePeriod } from '@/features/finance/useFinancePeriod'
import { filterByDateRange } from '@/features/finance/summaryPeriod'
import { db } from '@/lib/db'
import { usePurchases, useSuppliers } from '@/hooks/useFinance'
import { usePayments } from '@/hooks/useMoneyRecords'
import { outstandingFor } from '@/features/finance/moneyService'
import { BalanceCell, PaymentsPanel } from '@/features/finance/PaymentsPanel'
import { useRole } from '@/hooks/useRole'
import { FacilityField } from '@/features/finance/FacilityField'
import { purchaseItemsTotal } from '@/features/finance/financeService'
import { CalcExplainer } from '@/features/finance/CalcExplainer'
import { explainAll } from '@/features/finance/calculationGuide'
import { fmtDate, fmtMoney, fmtNumber, todayISO } from '@/features/finance/format'
import { Field, ModalShell, RowActions, StateMessage, inputCls, tdCls } from '@/features/finance/ui'
import { CustomSelect } from '@/components/shared/form-fields'
import type {
  Purchase,
  PurchaseDraft,
  PurchaseItem,
  PurchaseStatus,
  Supplier,
} from '@/features/finance/types'
import { useToast } from '@/hooks/useToast'
import type { TabCreateProps } from '@/features/finance/tabs'
import { PurchasesCharts } from '@/features/finance/PurchasesCharts'

const STATUS_LABELS: Record<PurchaseStatus, string> = {
  pendiente: 'Pendiente',
  recibida: 'Recibida',
  pagada: 'Pagada',
  cancelada: 'Cancelada',
}

const STATUS_TONES: Record<PurchaseStatus, BadgeProps['tone']> = {
  pendiente: 'neutral',
  recibida: 'info',
  pagada: 'success',
  cancelada: 'error',
}

const EMPTY_ITEM: PurchaseItem = {
  supply: null,
  description: '',
  quantity: 0,
  unitCost: 0,
  subtotal: 0,
}

function emptyDraft(facilityId: string | null): PurchaseDraft {
  return {
    supplier: '',
    // Starts on the facility active in the header; the form lets the user pick
    // another. null (consolidated view) leaves the purchase unassigned.
    facility: facilityId,
    date: todayISO(),
    invoiceNumber: '',
    status: 'pendiente',
    notes: '',
    items: [{ ...EMPTY_ITEM }],
  }
}

function toDraft(p: Purchase): PurchaseDraft {
  return {
    supplier: p.supplier,
    facility: p.facility,
    date: p.date,
    invoiceNumber: p.invoiceNumber,
    status: p.status,
    notes: p.notes,
    items: p.items.map((i) => ({ ...i })),
  }
}

function useSupplyOptions(facilityOverride?: string | null) {
  const { facilityId: activeFacilityId } = useActiveFacility()
  const targetFacility = facilityOverride !== undefined ? facilityOverride : activeFacilityId
  const supplies = useLiveQuery(() => db.supplies.filter((r) => !r.deleted_at).toArray(), [])
  return useMemo(
    () => [
      { value: '', label: 'Sin vincular' },
      ...scopedToFacility(supplies ?? [], targetFacility)
        .map((s) => ({ value: String(s.id), label: String(s.name ?? s.id) }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    ],
    [supplies, targetFacility],
  )
}

function PurchaseForm({
  initial,
  title,
  isNew = false,
  createdAt,
  suppliers,
  onClose,
  onSave,
}: {
  initial: PurchaseDraft
  title: string
  isNew?: boolean
  createdAt?: string
  suppliers: Supplier[]
  onClose: () => void
  onSave: (draft: PurchaseDraft) => Promise<void>
}) {
  const [draft, setDraft] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const supplyOptions = useSupplyOptions(draft.facility)

  const supplierOptions = useMemo(
    () => [
      { value: '', label: 'Selecciona un proveedor' },
      ...suppliers
        .filter((s) => s.isActive || s.id === initial.supplier)
        .map((s) => ({ value: s.id, label: s.name })),
    ],
    [suppliers, initial.supplier],
  )

  const set = <K extends keyof PurchaseDraft>(key: K, value: PurchaseDraft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }))

  const setItem = (index: number, patch: Partial<PurchaseItem>) =>
    setDraft((d) => ({
      ...d,
      items: d.items.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    }))

  const addItem = () => setDraft((d) => ({ ...d, items: [...d.items, { ...EMPTY_ITEM }] }))

  const removeItem = (index: number) =>
    setDraft((d) => ({
      ...d,
      items: d.items.length > 1 ? d.items.filter((_, i) => i !== index) : d.items,
    }))

  const submit = async () => {
    if (!draft.supplier) {
      setError('Selecciona el proveedor de la compra.')
      return
    }
    if (!draft.date) {
      setError('La fecha de la compra es obligatoria.')
      return
    }
    if (isMissing(draft.invoiceNumber, initial.invoiceNumber, !isNew)) {
      setError(requiredMessage('Número de factura'))
      return
    }
    // The description is required unless the item is linked to a supply (which names it).
    if (
      draft.items.some(
        (i, n) => !i.supply && isMissing(i.description, initial.items[n]?.description, !isNew),
      )
    ) {
      setError(requiredMessage('Descripción del ítem'))
      return
    }
    if (draft.items.some((i) => i.quantity <= 0 || i.unitCost < 0)) {
      setError('Cada ítem necesita una cantidad mayor a cero y un costo unitario válido.')
      return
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
      icon="shopping-cart"
      onClose={onClose}
      onSubmit={submit}
      saving={saving}
      error={error}
    >
      <FormGrid>
        <Field id="purchase-supplier" label="Proveedor" required>
          <CustomSelect
            id="purchase-supplier"
            value={draft.supplier}
            onChange={(v) => set('supplier', v)}
            options={supplierOptions}
          />
        </Field>
        <Field id="purchase-date" label="Fecha" required>
          <input
            id="purchase-date"
            type="date"
            className={inputCls}
            value={draft.date}
            onChange={(e) => set('date', e.target.value)}
          />
        </Field>
        <Field id="purchase-invoice" label="Número de factura" required>
          <input
            id="purchase-invoice"
            className={inputCls}
            value={draft.invoiceNumber}
            onChange={(e) => set('invoiceNumber', e.target.value)}
          />
        </Field>
        <Field id="purchase-status" label="Estado">
          <CustomSelect
            id="purchase-status"
            value={draft.status}
            onChange={(v) => set('status', v as PurchaseStatus)}
            options={Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))}
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Recibida o pagada, cada línea con insumo entra al inventario a su costo y ya no se puede
            cambiar. Pagada registra el pago de lo que falte, con fecha de hoy.
          </p>
        </Field>
        <FacilityField
          id="purchase-facility"
          value={draft.facility}
          initial={initial.facility}
          isNew={isNew}
          onChange={(v) => set('facility', v)}
        />
        <div>
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-semibold text-foreground">Ítems de la compra</p>
            <Button
              size="sm"
              variant="outline"
              iconLeft={<Icon name="plus" size={13} />}
              onClick={addItem}
            >
              Agregar ítem
            </Button>
          </div>

          <div className="flex flex-col gap-3">
            {draft.items.map((item, index) => (
              <div key={index} className="border border-border rounded-lg p-3 flex flex-col gap-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field id={`item-desc-${index}`} label="Descripción" required={!item.supply}>
                    <input
                      id={`item-desc-${index}`}
                      className={inputCls}
                      value={item.description}
                      onChange={(e) => setItem(index, { description: e.target.value })}
                    />
                  </Field>
                  <Field id={`item-supply-${index}`} label="Insumo vinculado" optional>
                    <CustomSelect
                      id={`item-supply-${index}`}
                      value={item.supply ?? ''}
                      onChange={(v) => setItem(index, { supply: v || null })}
                      options={supplyOptions}
                    />
                  </Field>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end">
                  <Field id={`item-qty-${index}`} label="Cantidad" required>
                    <NumberValueInput
                      bare
                      id={`item-qty-${index}`}
                      className={inputCls}
                      decimals={QTY_DECIMALS}
                      value={item.quantity || null}
                      onValueChange={(n) => setItem(index, { quantity: n ?? 0 })}
                    />
                  </Field>
                  <Field id={`item-cost-${index}`} label="Costo unitario" required>
                    <NumberValueInput
                      bare
                      id={`item-cost-${index}`}
                      className={inputCls}
                      value={item.unitCost || null}
                      onValueChange={(n) => setItem(index, { unitCost: n ?? 0 })}
                    />
                  </Field>
                  <div>
                    <p className="text-xs font-semibold text-foreground mb-1">Subtotal</p>
                    <p className="h-9 flex items-center text-sm font-semibold text-foreground tabular-nums">
                      {fmtMoney(item.quantity * item.unitCost)}
                    </p>
                  </div>
                  <div className="flex justify-end">
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={draft.items.length === 1}
                      iconLeft={<Icon name="trash-2" size={13} />}
                      onClick={() => removeItem(index)}
                    >
                      Quitar
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between mt-3 pt-3 border-t border-border">
            <span className="text-sm font-bold text-foreground">Total de la compra</span>
            <span className="text-sm font-bold text-foreground tabular-nums">
              {fmtMoney(purchaseItemsTotal(draft.items))}
            </span>
          </div>
        </div>

        <Field id="purchase-created-at" label="Fecha de creación">
          <CreatedAtValue id="purchase-created-at" createdAt={createdAt} className={inputCls} />
        </Field>
        <Field id="purchase-notes" label="Notas" optional>
          <NotesInput
            id="purchase-notes"
            rows={3}
            className={inputCls}
            value={draft.notes}
            onChange={(e) => set('notes', e.target.value)}
          />
        </Field>
      </FormGrid>
    </ModalShell>
  )
}

export function PurchasesTab({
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
  const { purchases, loading, error, create, update, remove } = usePurchases()
  const showToast = useToast()
  const { suppliers, loading: suppliersLoading } = useSuppliers()
  const { canWrite, canDelete } = useRole()
  const { facilityId, facilities } = useActiveFacility()
  const facilityNameOf = (id?: string | null) =>
    (id && facilities.find((f) => f.id === id)?.name) || ''
  // Every line of the purchase: what was bought, how much and at what unit cost.
  const itemsText = (p: Purchase) =>
    p.items
      .map((i) => `${i.description} ${fmtNumber(i.quantity)} x ${fmtMoney(i.unitCost)}`)
      .join('; ')
  const setCreating = onCreatingChange
  const [editing, setEditing] = useState<Purchase | null>(null)
  const [deleting, setDeleting] = useState<Purchase | null>(null)
  const [paying, setPaying] = useState<Purchase | null>(null)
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
    const row = purchases.find((r) => r.id === focusId)
    if (row) {
      setPaying(row)
      openedByFocus.current = true
      onFocused?.()
    }
  }, [focusId, purchases, onFocused])
  const { payments } = usePayments()
  // A cancelled purchase owes nothing.
  const owedOf = (p: Purchase) =>
    p.status === 'cancelada' ? 0 : outstandingFor(p.totalAmount, payments, p.id)
  const lockOf = useFacilityLock()
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const columns = useMemo(
    () => [
      col<Purchase>({
        key: 'date',
        label: 'Fecha de la compra',
        filter: 'date',
        value: (p) => p.date,
      }),
      col<Purchase>({
        key: 'supplier',
        label: 'Proveedor',
        filter: 'list',
        value: (p) => p.supplierName,
      }),
      col<Purchase>({
        key: 'invoice',
        label: 'Número de factura',
        filter: 'list',
        value: (p) => p.invoiceNumber,
      }),
      col<Purchase>({
        key: 'items',
        label: 'Cantidad de ítems',
        filter: 'number',
        value: (p) => p.items.length,
      }),
      col<Purchase>({ key: 'detail', label: 'Detalle', filter: 'text', value: itemsText }),
      col<Purchase>({
        key: 'total',
        label: 'Total de la compra',
        filter: 'number',
        format: 'money',
        value: (p) => p.totalAmount,
      }),
      col<Purchase>({
        key: 'status',
        label: 'Estado de pago',
        filter: 'list',
        options: Object.keys(STATUS_LABELS),
        optionLabels: STATUS_LABELS,
        value: (p) => p.status,
      }),
      col<Purchase>({
        key: 'owed',
        label: 'Saldo por pagar',
        filter: 'number',
        format: 'money',
        value: (p) =>
          p.status === 'cancelada' ? 0 : outstandingFor(p.totalAmount, payments, p.id),
      }),
      col<Purchase>({
        key: 'sede',
        label: 'Sede',
        filter: 'list',
        value: (p) => facilityNameOf(p.facility),
      }),
      col<Purchase>({
        key: 'createdAt',
        label: 'Fecha de creación',
        filter: 'date',
        value: (p) => p.createdAt ?? '',
      }),
      notesCol<Purchase>('notas', (r) => r.notes, 'Notas de la compra'),
      plainCol<Purchase>('acciones', 'Acciones', 'right'),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [payments, facilities],
  )
  const periodFilter = useFinancePeriod('month')
  const filteredPurchases = useMemo(
    () => filterByDateRange(purchases, (p) => p.date, periodFilter.range),
    [purchases, periodFilter.range],
  )
  const [query, setQuery] = useState('')
  const searched = useMemo(
    () => searchRows(filteredPurchases, query, columnSearchText(columns)),
    [filteredPurchases, query, columns],
  )
  const table = useTableControls(searched, columns, {}, { key: 'date', dir: 'desc' })
  const pager = usePagination(table.rows, [query, table.filters, periodFilter.range])

  const confirmDelete = async () => {
    if (!deleting) return
    setDeleteBusy(true)
    setDeleteError(null)
    try {
      await remove(deleting.id)
      setDeleting(null)
      showToast(`Compra a ${deleting.supplierName || 'proveedor'} eliminada`)
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : String(e))
    } finally {
      setDeleteBusy(false)
    }
  }

  if (loading || suppliersLoading) return <TableSkeleton rows={5} label="Cargando compras…" />
  if (error)
    return <StateMessage tone="error">No se pudieron cargar las compras: {error}</StateMessage>

  const canCreate = canWrite && suppliers.some((s) => s.isActive)

  const supplierNameOf = (id: string | null | undefined) =>
    suppliers.find((x) => x.id === id)?.name ?? 'proveedor'
  const { suffix, inPeriod } = periodFilter
  const live = filteredPurchases.filter((p) => p.status !== 'cancelada')
  const bought = live.reduce((sum, p) => sum + p.totalAmount, 0)
  const owed = live.reduce((sum, p) => sum + owedOf(p), 0)
  const paid = Math.max(0, bought - owed)
  const owingCount = live.filter((p) => owedOf(p) > 0).length
  const bySupplier = [
    ...live
      .reduce(
        (acc, p) =>
          acc.set(p.supplierName || '-', (acc.get(p.supplierName || '-') ?? 0) + p.totalAmount),
        new Map<string, number>(),
      )
      .entries(),
  ].sort((a, b) => b[1] - a[1])
  const purchaseRows = (
    rows: Purchase[],
    amount: (purchase: Purchase) => number = (p) => p.totalAmount,
  ) =>
    rows.slice(0, 6).map((purchase) => ({
      label: purchase.invoiceNumber || purchase.supplierName || 'Compra',
      value: `${fmtDate(purchase.date)} · ${purchase.items.length} ítems · ${fmtMoney(amount(purchase))}`,
    }))
  const owedBySupplier = [
    ...live
      .reduce((acc, p) => {
        const amount = owedOf(p)
        if (amount <= 0) return acc
        const supplier = p.supplierName || '-'
        return acc.set(supplier, (acc.get(supplier) ?? 0) + amount)
      }, new Map<string, number>())
      .entries(),
  ].sort((a, b) => b[1] - a[1])
  const noPurchases = <KpiEmpty>Ninguna compra registrada {inPeriod}</KpiEmpty>

  return (
    <div className="space-y-6">
      <FinancePeriodBar ariaLabel="Período de compras" {...periodFilter.barProps} />
      <SummaryCards columns={3}>
        {(openCards) => (
          <>
            <KpiCard
              label={`Total comprado ${suffix}`}
              value={fmtMoney(bought)}
              sub={live.length ? `${live.length} compra(s) ${inPeriod}` : `Sin compras ${inPeriod}`}
              icon={<Icon name="shopping-cart" size={20} />}
              status={{ kind: 'info', count: bought }}
            >
              <KpiDistribution
                open={openCards}
                label="Compras por proveedor"
                max={4}
                empty={noPurchases}
                items={bySupplier.map(([supplier, amount]) => ({
                  key: supplier,
                  label: supplier,
                  count: fmtMoney(amount),
                  value: amount,
                  icon: <Icon name="truck" size={15} />,
                  chipClass: 'bg-info-100 text-info-foreground',
                  barClass: 'bg-info',
                  tooltip: (
                    <ChartTooltip
                      title={`Compras de ${supplier}`}
                      rows={purchaseRows(
                        live
                          .filter((purchase) => (purchase.supplierName || '-') === supplier)
                          .sort((a, b) => b.totalAmount - a.totalAmount),
                      )}
                    />
                  ),
                }))}
              />
              <CalcExplainer items={explainAll(['compra-total'], 'profesional')} />
            </KpiCard>
            <KpiCard
              label={`Pagado ${suffix}`}
              value={fmtMoney(paid)}
              sub={
                bought > 0
                  ? `${Math.round((paid / bought) * 100)}% del total comprado`
                  : `Sin compras ${inPeriod}`
              }
              icon={<Icon name="circle-check" size={20} />}
              status={{ kind: 'good', count: paid }}
            >
              <KpiDistribution
                open={openCards}
                label="Estado de pago"
                empty={noPurchases}
                items={[
                  {
                    key: 'paid',
                    label: 'Pagado',
                    count: fmtMoney(paid),
                    value: paid,
                    icon: <Icon name="circle-check" size={15} />,
                    chipClass: 'bg-success-100 text-success-foreground',
                    barClass: 'bg-success',
                    tooltip: (
                      <ChartTooltip
                        title="Compras pagadas"
                        rows={purchaseRows(live.filter((purchase) => owedOf(purchase) === 0))}
                      />
                    ),
                  },
                  {
                    key: 'owed',
                    label: 'Por pagar',
                    count: fmtMoney(owed),
                    value: owed,
                    icon: <Icon name="clock" size={15} />,
                    chipClass: 'bg-warning-100 text-warning-foreground',
                    barClass: 'bg-warning',
                    tooltip: (
                      <ChartTooltip
                        title="Compras con saldo pendiente"
                        rows={purchaseRows(
                          live.filter((purchase) => owedOf(purchase) > 0),
                          (purchase) => owedOf(purchase),
                        )}
                      />
                    ),
                  },
                ]}
              />
              <CalcExplainer items={explainAll(['compra-estado'], 'profesional')} />
            </KpiCard>
            <KpiCard
              label={`Por pagar ${suffix}`}
              value={fmtMoney(owed)}
              sub={
                owingCount
                  ? `${owingCount} compra(s) con saldo`
                  : 'Ninguna compra con saldo pendiente'
              }
              icon={<Icon name="clock" size={20} />}
              status={{ kind: 'warn', count: owed }}
            >
              <KpiDistribution
                open={openCards}
                label="Saldo por proveedor"
                max={4}
                empty={<KpiEmpty>Ninguna compra con saldo pendiente {inPeriod}</KpiEmpty>}
                note="El saldo de cada compra es su total menos los pagos registrados. Las compras canceladas no suman."
                items={owedBySupplier.map(([supplier, amount]) => ({
                  key: supplier,
                  label: supplier,
                  count: fmtMoney(amount),
                  value: amount,
                  icon: <Icon name="truck" size={15} />,
                }))}
              />
            </KpiCard>
          </>
        )}
      </SummaryCards>
      <PurchasesCharts
        purchases={filteredPurchases}
        payments={payments}
        {...periodFilter.chartProps}
      />
      <div className="space-y-3">
        <ListPanelTitle
          title={`Compras ${suffix}`}
          subtitle={
            filteredPurchases.length
              ? `${filteredPurchases.length} compra(s) ${inPeriod} · Las compras no canceladas alimentan el gasto en insumos`
              : `Sin compras ${inPeriod}. Las compras no canceladas alimentan el gasto en insumos.`
          }
        />
        <ListPanel
          toolbar={
            <ListPanelHeader>
              <SearchField
                variant="toolbar"
                placeholder="Buscar compras…"
                aria-label="Buscar compras"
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
          {filteredPurchases.length === 0 ? (
            <EmptyState
              icon="shopping-cart"
              title={`Sin compras ${inPeriod}`}
              description={
                !canCreate
                  ? 'Registra primero un proveedor activo para poder cargar compras.'
                  : purchases.length === 0
                    ? 'Agrega tu primera compra para comenzar.'
                    : 'No hay compras registradas para el período seleccionado.'
              }
            />
          ) : (
            <>
              <DataTable isEmpty={table.rows.length === 0}>
                <DataHead>
                  <ColumnHeads columns={columns} controls={table} />
                </DataHead>
                <tbody>
                  {pager.rows.map((p) => (
                    <DataRow key={p.id} lock={lockOf(p.facility)}>
                      <DateCell value={fmtDate(p.date)} className="text-foreground" />
                      <td className={cn(tdCls, 'font-medium')}>
                        {p.supplierName || '-'}
                        <DirtyIndicator isDirty={p.pending} />
                      </td>
                      <IdCell>{p.invoiceNumber || '-'}</IdCell>
                      <QtyCell value={fmtNumber(p.items.length)} className="font-normal" />
                      <td className={cn(tdCls, 'max-w-[18rem] break-words')} title={itemsText(p)}>
                        {itemsText(p) || '-'}
                      </td>
                      <MoneyCell value={fmtMoney(p.totalAmount)} tone="expense" />
                      <td className={tdCls}>
                        <Badge tone={STATUS_TONES[p.status]}>{STATUS_LABELS[p.status]}</Badge>
                      </td>
                      <td className={cn(tdCls, 'text-right')}>
                        {p.status === 'cancelada' ? (
                          '-'
                        ) : (
                          <BalanceCell
                            owed={owedOf(p)}
                            settled="Pagada"
                            onOpen={() => setPaying(p)}
                          />
                        )}
                      </td>
                      <td className={tdCls}>{facilityNameOf(p.facility) || '-'}</td>
                      <CreatedAtCell value={p.createdAt} />
                      <NoteCell note={p.notes || null} maxWidthClass="max-w-[16rem]" />
                      <td className={tdCls}>
                        <RowActions
                          onEdit={
                            canWrite && !blocks(lockOf(p.facility), 'edit')
                              ? () => setEditing(p)
                              : undefined
                          }
                          onDelete={
                            canDelete && !blocks(lockOf(p.facility), 'delete')
                              ? () => setDeleting(p)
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
        <PurchaseForm
          initial={emptyDraft(facilityId)}
          title="Nueva compra"
          isNew
          createdAt={undefined}
          suppliers={suppliers}
          onClose={() => setCreating(false)}
          onSave={async (draft) => {
            await create(draft)
            showToast(`Compra a ${supplierNameOf(draft.supplier)} registrada`)
          }}
        />
      )}

      {paying && (
        <PaymentsPanel
          target="purchase"
          targetId={paying.id}
          label={`Compra ${paying.invoiceNumber || paying.supplierName}`}
          amount={paying.totalAmount}
          facility={paying.facility}
          onClose={closePaying}
        />
      )}

      {editing && (
        <PurchaseForm
          initial={toDraft(editing)}
          title="Editar compra"
          suppliers={suppliers}
          createdAt={editing.createdAt}
          onClose={() => setEditing(null)}
          onSave={async (draft) => {
            await update(editing.id, draft)
            showToast(`Compra a ${supplierNameOf(draft.supplier)} actualizada`)
          }}
        />
      )}

      {deleting && (
        <DeleteConfirmModal
          title="Eliminar compra"
          question={
            <>
              ¿Seguro que quieres eliminar la compra de{' '}
              <strong>{deleting.supplierName || 'este proveedor'}</strong> por{' '}
              <strong>{fmtMoney(deleting.totalAmount)}</strong>?
            </>
          }
          guidance="Úsalo solo si la registraste por error: también quita su gasto del estado de resultados."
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
