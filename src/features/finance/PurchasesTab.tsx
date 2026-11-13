import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import { TableSkeleton } from '@/components/ui/skeleton'
import { useFacilityLock } from '@/hooks/useFacilityLock'
import { blocks, lockedRowProps, LOCKED_ROW_CLASS } from '@/lib/facilityLock'
import { FormGrid } from '@/components/molecules/form-grid'
import { QTY_DECIMALS } from '@/lib/quantity'
import { isMissing, requiredMessage } from '@/lib/requiredFields'
import { colMinWidth } from '@/lib/tableWidths'
import { SectionCard } from '@/components/molecules/section-card'
import { NumberValueInput } from '@/components/ui/number-input'
import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { cn } from '@/lib/utils'
import { Badge, type BadgeProps } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { useActiveFacility } from '@/context/facility-context'
import { db } from '@/lib/db'
import { usePurchases, useSuppliers } from '@/hooks/useFinance'
import { useRole } from '@/hooks/useRole'
import { FacilityField } from './FacilityField'
import { purchaseItemsTotal } from './financeService'
import { CalcExplainer } from './CalcExplainer'
import { explainAll } from './calculationGuide'
import { fmtDate, fmtMoney, fmtNumber, todayISO } from './format'
import {
  ConfirmDialog,
  EmptyState,
  Field,
  ModalShell,
  RowActions,
  SelectNative,
  StateMessage,
  inputCls,
  tdCls,
  thCls,
} from './ui'
import type { Purchase, PurchaseDraft, PurchaseItem, PurchaseStatus, Supplier } from './types'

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

function useSupplyOptions() {
  const supplies = useLiveQuery(() => db.supplies.filter((r) => !r.deleted_at).toArray(), [])
  return useMemo(
    () => [
      { value: '', label: 'Sin vincular' },
      ...(supplies ?? [])
        .map((s) => ({ value: String(s.id), label: String(s.name ?? s.id) }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    ],
    [supplies],
  )
}

function PurchaseForm({
  initial,
  title,
  isNew = false,
  suppliers,
  onClose,
  onSave,
}: {
  initial: PurchaseDraft
  title: string
  isNew?: boolean
  suppliers: Supplier[]
  onClose: () => void
  onSave: (draft: PurchaseDraft) => Promise<void>
}) {
  const [draft, setDraft] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const supplyOptions = useSupplyOptions()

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
      submitLabel={isNew ? 'Guardar compra' : 'Guardar cambios'}
      saving={saving}
      error={error}
    >
      <FormGrid>
        <Field id="purchase-supplier" label="Proveedor" required>
          <SelectNative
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
          <SelectNative
            id="purchase-status"
            value={draft.status}
            onChange={(v) => set('status', v as PurchaseStatus)}
            options={Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))}
          />
        </Field>
        <FacilityField
          id="purchase-facility"
          value={draft.facility}
          initial={initial.facility}
          isNew={isNew}
          onChange={(v) => set('facility', v)}
        />
      </FormGrid>

      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-semibold text-foreground">Ítems de la compra</p>
          <Button
            size="sm"
            variant="secondary"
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
                  <SelectNative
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

      <Field id="purchase-notes" label="Notas" optional>
        <textarea
          id="purchase-notes"
          rows={3}
          className={cn(inputCls, 'h-auto py-2 resize-y')}
          value={draft.notes}
          onChange={(e) => set('notes', e.target.value)}
        />
      </Field>
    </ModalShell>
  )
}

export function PurchasesTab() {
  const { purchases, loading, error, create, update, remove } = usePurchases()
  const { suppliers, loading: suppliersLoading } = useSuppliers()
  const { canWrite, canDelete } = useRole()
  const { facilityId } = useActiveFacility()
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<Purchase | null>(null)
  const [deleting, setDeleting] = useState<Purchase | null>(null)
  const lockOf = useFacilityLock()
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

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

  if (loading || suppliersLoading) return <TableSkeleton rows={5} label="Cargando compras…" />
  if (error)
    return <StateMessage tone="error">No se pudieron cargar las compras: {error}</StateMessage>

  const canCreate = canWrite && suppliers.some((s) => s.isActive)

  return (
    <>
      <SectionCard
        className="overflow-hidden"
        title="Compras"
        subtitle="Las compras no canceladas del período alimentan el gasto en insumos"
        action={
          canWrite && (
            <Button
              size="sm"
              iconLeft={<Icon name="shopping-cart" size={14} />}
              disabled={!canCreate}
              onClick={() => setCreating(true)}
            >
              Nueva compra
            </Button>
          )
        }
      >
        <CalcExplainer
          items={explainAll(['compra-total', 'compra-estado'], 'profesional')}
          className="border-b border-border px-5 py-2"
        />
        {purchases.length === 0 ? (
          <EmptyState
            icon="shopping-cart"
            message={
              canCreate
                ? 'Todavía no hay compras registradas.'
                : 'Registra primero un proveedor activo para poder cargar compras.'
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={cn(thCls, colMinWidth('Fecha'))}>Fecha</th>
                  <th className={cn(thCls, colMinWidth('Proveedor'))}>Proveedor</th>
                  <th className={cn(thCls, colMinWidth('Factura'))}>Factura</th>
                  <th className={cn(thCls, 'text-right', colMinWidth('Ítems'))}>Ítems</th>
                  <th className={cn(thCls, 'text-right', colMinWidth('Total'))}>Total</th>
                  <th className={cn(thCls, colMinWidth('Estado'))}>Estado</th>
                  <th className={cn(thCls, 'text-right', colMinWidth('Acciones'))} />
                </tr>
              </thead>
              <tbody className="divide-y divide-muted">
                {purchases.map((p) => (
                  <tr
                    key={p.id}
                    {...lockedRowProps(lockOf(p.facility))}
                    className={cn(
                      'hover:bg-background transition-colors duration-[120ms]',
                      lockOf(p.facility) && LOCKED_ROW_CLASS,
                    )}
                  >
                    <td className={tdCls}>{fmtDate(p.date)}</td>
                    <td className={cn(tdCls, 'font-medium')}>
                      {p.supplierName || '-'}
                      <DirtyIndicator isDirty={p.pending} />
                    </td>
                    <td className={cn(tdCls, 'font-mono text-xs')}>{p.invoiceNumber || '-'}</td>
                    <td className={cn(tdCls, 'text-right tabular-nums')}>
                      {fmtNumber(p.items.length)}
                    </td>
                    <td className={cn(tdCls, 'text-right tabular-nums font-semibold')}>
                      {fmtMoney(p.totalAmount)}
                    </td>
                    <td className={tdCls}>
                      <Badge tone={STATUS_TONES[p.status]}>{STATUS_LABELS[p.status]}</Badge>
                    </td>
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {creating && (
        <PurchaseForm
          initial={emptyDraft(facilityId)}
          title="Nueva compra"
          isNew
          suppliers={suppliers}
          onClose={() => setCreating(false)}
          onSave={create}
        />
      )}

      {editing && (
        <PurchaseForm
          initial={toDraft(editing)}
          title="Editar compra"
          suppliers={suppliers}
          onClose={() => setEditing(null)}
          onSave={(draft) => update(editing.id, draft)}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title="Eliminar compra"
          description={
            deleteError
              ? `No se pudo eliminar: ${deleteError}`
              : `Se eliminará la compra de ${deleting.supplierName || 'este proveedor'} por ${fmtMoney(deleting.totalAmount)}.`
          }
          confirmLabel="Eliminar"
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
