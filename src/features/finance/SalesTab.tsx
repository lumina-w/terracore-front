import { useEffect, useMemo, useState, useRef } from 'react'
import { EmptyState } from '@/components/molecules/empty-state'
import { batchMovementsDelta, useBatchMovements } from '@/hooks/useBatchMovements'
import { useLiveQuery } from 'dexie-react-hooks'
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
import { FinancePeriodBar } from './FinancePeriodBar'
import { useFinancePeriod } from './useFinancePeriod'
import { filterByDateRange } from './summaryPeriod'
import { cn } from '@/lib/utils'
import { FacilityField } from './FacilityField'
import { fmtDate, fmtMoney, fmtNumber, todayISO } from './format'
import { availableToSell, outstandingFor, paidFor, saleTotal } from './moneyService'
import type { Sale, SaleDraft } from './moneyTypes'
import { BalanceCell, PaymentsPanel } from './PaymentsPanel'
import { Field, ModalShell, RowActions, inputCls, tdCls } from './ui'
import { CustomSelect } from '@/components/shared/form-fields'
import { useToast } from '@/hooks/useToast'
import type { TabCreateProps } from './tabs'
import { SalesCharts } from './SalesCharts'

interface BatchOption {
  id: string
  code: string
  product: string
  unit: string
  quantity: number
}

function useBatchOptions(): BatchOption[] {
  const rows = useLiveQuery(() => db.production_batches.filter((r) => !r.deleted_at).toArray(), [])
  return useMemo(
    () =>
      (rows ?? [])
        .map((r) => ({
          id: String(r.id),
          code: String(r.batch_code ?? r.id),
          product: String(r.product ?? r.name ?? r.product_type ?? ''),
          unit: String(r.unit ?? ''),
          quantity: Number(r.quantity ?? 0),
        }))
        .sort((a, b) => a.code.localeCompare(b.code)),
    [rows],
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
  const { id: _id, total: _total, pending: _pending, ...draft } = s
  return draft
}

export function SaleForm({
  initial,
  editingId,
  title,
  isNew = false,
  allSales,
  batches,
  onClose,
  onSave,
}: {
  initial: SaleDraft
  editingId?: string
  title: string
  isNew?: boolean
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
  const batch = batches.find((b) => b.id === draft.batch) ?? null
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
    const picked = batches.find((b) => b.id === id)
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
              ...batches.map((b) => ({ value: b.id, label: `${b.code} · ${b.product}` })),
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
      </FormGrid>
      <Field id="sale-notes" label="Notas" optional>
        <textarea
          id="sale-notes"
          rows={2}
          className={cn(inputCls, 'h-auto py-2 resize-y')}
          value={draft.notes}
          onChange={(e) => set('notes', e.target.value)}
        />
      </Field>
    </ModalShell>
  )
}

export function SalesTab({
  focusId,
  onFocused,
  onFocusClosed,
  newSaleBatch,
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
  const [presetBatch, setPresetBatch] = useState<string | null>(null)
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
    setPresetBatch(newSaleBatch)
    setCreating(true)
    onNewSaleOpened?.()
  }, [newSaleBatch, batches, onNewSaleOpened, setCreating])
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const batchCode = useMemo(() => new Map(batches.map((b) => [b.id, b.code])), [batches])
  const owedOf = (s: Sale) => outstandingFor(s.total, payments, s.id)
  const statusOf = (s: Sale) => saleStatus(owedOf(s), paidFor(payments, s.id))

  const columns = useMemo(
    () => [
      col<Sale>({ key: 'date', label: 'Fecha', filter: 'date', value: (s) => s.date }),
      col<Sale>({ key: 'product', label: 'Producto', filter: 'list', value: (s) => s.product }),
      col<Sale>({ key: 'customer', label: 'Cliente', filter: 'text', value: (s) => s.customer }),
      col<Sale>({
        key: 'batch',
        label: 'Lote',
        filter: 'list',
        value: (s) => (s.batch ? (batchCode.get(s.batch) ?? '') : ''),
      }),
      col<Sale>({
        key: 'quantity',
        label: 'Cantidad',
        filter: 'number',
        rangeDecimals: QTY_DECIMALS,
        value: (s) => s.quantity,
      }),
      col<Sale>({
        key: 'price',
        label: 'Precio unit.',
        filter: 'number',
        format: 'money',
        value: (s) => s.unitPrice,
      }),
      col<Sale>({
        key: 'total',
        label: 'Total',
        filter: 'number',
        format: 'money',
        value: (s) => s.total,
      }),
      col<Sale>({
        key: 'owed',
        label: 'Por cobrar',
        filter: 'number',
        format: 'money',
        value: (s) => outstandingFor(s.total, payments, s.id),
      }),
      col<Sale>({
        key: 'status',
        label: 'Estado',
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
      plainCol<Sale>('notas', 'Notas'),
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

  return (
    <div className="space-y-6">
      <FinancePeriodBar
        ariaLabel="Período de ventas"
        period={periodFilter.period}
        onPeriodChange={periodFilter.setPeriod}
        custom={periodFilter.custom}
        onCustomChange={periodFilter.setCustom}
        today={periodFilter.today}
      />
      <SalesCharts sales={filteredSales} payments={payments} />
      <div className="space-y-3">
        <ListPanelTitle
          title="Ventas"
          subtitle={
            filteredSales.length
              ? `${filteredSales.length} venta(s) · ${fmtMoney(total)} vendidos · ${fmtMoney(owed)} por cobrar`
              : 'Lo que vendes, a su precio real. Una venta de un lote descuenta lo que el lote tiene disponible.'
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
          {sales.length === 0 ? (
            <EmptyState
              icon="hand-coins"
              title="Sin ventas registradas"
              description="Agrega tu primera venta para comenzar."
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
                      <td className={tdCls}>{fmtDate(s.date)}</td>
                      <td className={cn(tdCls, 'font-medium')}>
                        {s.product}
                        <DirtyIndicator isDirty={s.pending} />
                      </td>
                      <td className={tdCls}>{s.customer || '-'}</td>
                      <td className={tdCls}>{s.batch ? (batchCode.get(s.batch) ?? '-') : '-'}</td>
                      <td className={cn(tdCls, 'text-right tabular-nums')}>
                        {fmtNumber(s.quantity)} {s.unit}
                      </td>
                      <td className={cn(tdCls, 'text-right tabular-nums')}>
                        {fmtMoney(s.unitPrice)}
                      </td>
                      <td className={cn(tdCls, 'text-right tabular-nums font-semibold')}>
                        {fmtMoney(s.total)}
                      </td>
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
                      <td className={cn(tdCls, 'max-w-[16rem] break-words')}>{s.notes || '-'}</td>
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
            const b = presetBatch ? batches.find((x) => x.id === presetBatch) : undefined
            return b ? { ...draft, batch: b.id, product: b.product, unit: b.unit } : draft
          })()}
          title="Nueva venta"
          isNew
          allSales={allSales}
          batches={batches}
          onClose={() => {
            setCreating(false)
            setPresetBatch(null)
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
