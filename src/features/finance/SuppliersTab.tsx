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
  IdCell,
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
import { TableSkeleton } from '@/components/ui/skeleton'
import { FormGrid } from '@/components/molecules/form-grid'
import { NotesInput } from '@/components/molecules/form-modal'
import { CreatedAtValue } from '@/components/molecules/created-at-field'
import { isMissing, requiredMessage } from '@/lib/requiredFields'
import { filterNit, nitError } from '@/lib/nit'
import { PhoneInput } from '@/components/ui/phone-input'
import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { usePurchases, useSuppliers } from '@/hooks/useFinance'
import { useExpenses } from '@/hooks/useMoneyRecords'
import { useActiveFacility } from '@/context/facility-context'
import { scopedToFacility } from '@/features/facilities/facilitiesService'
import { db } from '@/lib/db'
import { usePayments } from '@/hooks/useMoneyRecords'
import { SuppliersCharts } from '@/features/finance/SuppliersCharts'
import { useRole } from '@/hooks/useRole'
import { KpiCard, KpiDistribution, KpiEmpty } from '@/components/molecules/kpi-card'
import { ChartTooltip } from '@/components/molecules/chart-tooltip'
import { SummaryCards } from '@/components/molecules/summary-cards'
import { Icon } from '@/components/ui/icon'
import { fmtDate, fmtMoney, fmtNumber } from '@/features/finance/format'
import { outstandingFor } from '@/features/finance/moneyService'
import { CalcExplainer } from '@/features/finance/CalcExplainer'
import { explainAll } from '@/features/finance/calculationGuide'
import { Field, ModalShell, RowActions, StateMessage, inputCls, tdCls } from '@/features/finance/ui'
import type { Supplier, SupplierDraft } from '@/features/finance/types'
import { useToast } from '@/hooks/useToast'
import type { TabCreateProps } from '@/features/finance/tabs'

const EMPTY: SupplierDraft = {
  name: '',
  nit: '',
  contactName: '',
  phone: '',
  email: '',
  address: '',
  notes: '',
  isActive: true,
}

function toDraft(s: Supplier): SupplierDraft {
  const { id: _id, createdAt: _createdAt, ...draft } = s
  return draft
}

function SupplierForm({
  initial,
  title,
  isNew = false,
  createdAt,
  onClose,
  onSave,
}: {
  initial: SupplierDraft
  title: string
  isNew?: boolean
  createdAt?: string
  onClose: () => void
  onSave: (draft: SupplierDraft) => Promise<void>
}) {
  const [draft, setDraft] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const set = <K extends keyof SupplierDraft>(key: K, value: SupplierDraft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }))

  const submit = async () => {
    if (!draft.name.trim()) {
      setError('El nombre del proveedor es obligatorio.')
      return
    }
    // Everything but the notes is required; on an old supplier a field that was
    // empty when the form opened stays optional (see lib/requiredFields.ts).
    const required: [string, string, string][] = [
      ['NIT', draft.nit, initial.nit],
      ['Contacto', draft.contactName, initial.contactName],
      ['Teléfono', draft.phone, initial.phone],
      ['Correo', draft.email, initial.email],
      ['Dirección', draft.address, initial.address],
    ]
    const missing = required.find(([, v, was]) => isMissing(v, was, !isNew))
    if (missing) {
      setError(requiredMessage(missing[0]))
      return
    }
    // Same rule as the account's NIT; one saved before it stays while unedited.
    const badNit = draft.nit !== initial.nit ? nitError(draft.nit) : null
    if (badNit) {
      setError(badNit)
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
      icon="truck"
      onClose={onClose}
      onSubmit={submit}
      saving={saving}
      error={error}
    >
      <FormGrid>
        <Field id="supplier-name" label="Nombre" required>
          <input
            id="supplier-name"
            className={inputCls}
            value={draft.name}
            onChange={(e) => set('name', e.target.value)}
          />
        </Field>
        <Field id="supplier-nit" label="NIT" required>
          <input
            id="supplier-nit"
            className={inputCls}
            placeholder="900123456-7"
            value={draft.nit}
            onChange={(e) => set('nit', filterNit(e.target.value))}
          />
        </Field>
        <Field id="supplier-contact" label="Contacto" required>
          <input
            id="supplier-contact"
            className={inputCls}
            value={draft.contactName}
            onChange={(e) => set('contactName', e.target.value)}
          />
        </Field>
        <Field id="supplier-phone" label="Teléfono" required>
          <PhoneInput id="supplier-phone" value={draft.phone} onChange={(v) => set('phone', v)} />
        </Field>
        <Field id="supplier-email" label="Correo" required>
          <input
            id="supplier-email"
            type="email"
            className={inputCls}
            value={draft.email}
            onChange={(e) => set('email', e.target.value)}
          />
        </Field>
        <Field id="supplier-address" label="Dirección" required>
          <input
            id="supplier-address"
            className={inputCls}
            value={draft.address}
            onChange={(e) => set('address', e.target.value)}
          />
        </Field>
        <Field id="supplier-created-at" label="Fecha de creación">
          <CreatedAtValue id="supplier-created-at" createdAt={createdAt} className={inputCls} />
        </Field>
        <Field id="supplier-notes" label="Notas" optional>
          <NotesInput
            id="supplier-notes"
            rows={3}
            className={inputCls}
            value={draft.notes}
            onChange={(e) => set('notes', e.target.value)}
          />
        </Field>
      </FormGrid>

      <Checkbox
        checked={draft.isActive}
        onCheckedChange={(checked) => set('isActive', checked)}
        label="Proveedor activo"
      />
    </ModalShell>
  )
}

export function SuppliersTab({ creating, onCreatingChange }: TabCreateProps) {
  const { facilityId } = useActiveFacility()
  const { suppliers: allSuppliers, loading, error, create, update, remove } = useSuppliers()
  const { purchases } = usePurchases()
  const { expenses } = useExpenses()
  const { payments } = usePayments()
  const rawSupplies = useLiveQuery(() => db.supplies.filter((r) => !r.deleted_at).toArray(), [])
  const rawSuppliers = useLiveQuery(() => db.suppliers.filter((r) => !r.deleted_at).toArray(), [])
  const suppliers = useMemo(() => {
    if (!facilityId) return allSuppliers
    const scopedSupplies = scopedToFacility(rawSupplies ?? [], facilityId)
    const supplierFacById = new Map(
      (rawSuppliers ?? []).map((r) => [String(r.id), (r.facility as string | null) ?? null]),
    )
    const linkedIds = new Set<string>()
    const linkedNames = new Set<string>()
    for (const p of purchases) {
      if (p.supplier) linkedIds.add(p.supplier)
      if (p.supplierName) linkedNames.add(p.supplierName.trim().toLowerCase())
    }
    for (const e of expenses) {
      if (e.supplier) linkedIds.add(e.supplier)
    }
    for (const s of scopedSupplies) {
      const name = String(s.supplier ?? '')
        .trim()
        .toLowerCase()
      if (name) linkedNames.add(name)
    }
    return allSuppliers.filter((s) => {
      const explicitFac = supplierFacById.get(s.id)
      if (explicitFac) return explicitFac === facilityId
      return linkedIds.has(s.id) || linkedNames.has(s.name.trim().toLowerCase())
    })
  }, [allSuppliers, facilityId, purchases, expenses, rawSupplies, rawSuppliers])
  const showToast = useToast()
  const { canWrite, canDelete } = useRole()
  const setCreating = onCreatingChange
  const [editing, setEditing] = useState<Supplier | null>(null)
  const [deleting, setDeleting] = useState<Supplier | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const columns = useMemo(
    () => [
      col<Supplier>({
        key: 'name',
        label: 'Nombre del proveedor',
        filter: 'list',
        value: (s) => s.name,
      }),
      col<Supplier>({ key: 'nit', label: 'NIT', filter: 'list', value: (s) => s.nit }),
      col<Supplier>({
        key: 'contact',
        label: 'Persona de contacto',
        filter: 'list',
        value: (s) => s.contactName,
      }),
      col<Supplier>({ key: 'phone', label: 'Teléfono', filter: 'list', value: (s) => s.phone }),
      col<Supplier>({
        key: 'email',
        label: 'Correo electrónico',
        filter: 'list',
        value: (s) => s.email,
      }),
      col<Supplier>({
        key: 'address',
        label: 'Dirección',
        filter: 'list',
        value: (s) => s.address,
      }),
      col<Supplier>({
        key: 'status',
        label: 'Estado del proveedor',
        filter: 'list',
        search: false,
        options: ['Activo', 'Inactivo'],
        value: (s) => (s.isActive ? 'Activo' : 'Inactivo'),
      }),
      col<Supplier>({
        key: 'createdAt',
        label: 'Fecha de creación',
        filter: 'date',
        value: (s) => s.createdAt,
      }),
      notesCol<Supplier>('notas', (r) => r.notes, 'Notas del proveedor'),
      plainCol<Supplier>('acciones', 'Acciones', 'right'),
    ],
    [],
  )
  const [query, setQuery] = useState('')
  const searched = useMemo(
    () => searchRows(suppliers, query, columnSearchText(columns)),
    [suppliers, query, columns],
  )
  const table = useTableControls(searched, columns, {}, { key: 'name', dir: 'asc' })
  const pager = usePagination(table.rows, [query, table.filters])

  const confirmDelete = async () => {
    if (!deleting) return
    setDeleteBusy(true)
    setDeleteError(null)
    try {
      await remove(deleting.id)
      setDeleting(null)
      showToast(`Proveedor ${deleting.name} eliminado`)
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : String(e))
    } finally {
      setDeleteBusy(false)
    }
  }

  if (loading) return <TableSkeleton rows={5} label="Cargando proveedores…" />
  if (error)
    return <StateMessage tone="error">No se pudieron cargar los proveedores: {error}</StateMessage>

  const activeCount = suppliers.filter((s) => s.isActive).length
  const livePurchases = purchases.filter((p) => p.status !== 'cancelada')
  const owedBySupplier = [
    ...livePurchases
      .reduce((acc, p) => {
        const amount = outstandingFor(p.totalAmount, payments, p.id)
        if (amount <= 0) return acc
        const supplier = p.supplierName || '-'
        return acc.set(supplier, (acc.get(supplier) ?? 0) + amount)
      }, new Map<string, number>())
      .entries(),
  ].sort((a, b) => b[1] - a[1])
  const owedTo = owedBySupplier.reduce((sum, [, amount]) => sum + amount, 0)

  return (
    <div className="space-y-6">
      <SummaryCards columns={2}>
        {(openCards) => (
          <>
            <KpiCard
              label="Proveedores activos"
              value={fmtNumber(activeCount)}
              sub={`${fmtNumber(suppliers.length)} registrado(s) en total`}
              icon={<Icon name="truck" size={20} />}
              status={{ kind: 'info' }}
            >
              <KpiDistribution
                open={openCards}
                label="Estado de los proveedores"
                empty={<KpiEmpty>Ningún proveedor registrado</KpiEmpty>}
                items={[
                  {
                    key: 'active',
                    label: 'Activos',
                    count: fmtNumber(activeCount),
                    value: activeCount,
                    icon: <Icon name="circle-check" size={15} />,
                    chipClass: 'bg-success-100 text-success-foreground',
                    barClass: 'bg-success',
                    tooltip: (
                      <ChartTooltip
                        title="Proveedores activos"
                        rows={suppliers
                          .filter((supplier) => supplier.isActive)
                          .slice(0, 6)
                          .map((supplier) => ({
                            label: supplier.name,
                            value: `${supplier.nit || 'NIT sin registrar'} · ${supplier.contactName || supplier.phone || supplier.email || 'Sin contacto'}`,
                          }))}
                      />
                    ),
                  },
                  {
                    key: 'inactive',
                    label: 'Inactivos',
                    count: fmtNumber(suppliers.length - activeCount),
                    value: suppliers.length - activeCount,
                    icon: <Icon name="circle-pause" size={15} />,
                    barClass: 'bg-destructive',
                    tooltip: (
                      <ChartTooltip
                        title="Proveedores inactivos"
                        rows={suppliers
                          .filter((supplier) => !supplier.isActive)
                          .slice(0, 6)
                          .map((supplier) => ({
                            label: supplier.name,
                            value: `${supplier.nit || 'NIT sin registrar'} · ${supplier.contactName || supplier.phone || supplier.email || 'Sin contacto'}`,
                          }))}
                      />
                    ),
                  },
                ]}
              />
              <CalcExplainer items={explainAll(['proveedores'], 'profesional')} />
            </KpiCard>
            <KpiCard
              label="Por pagar a proveedores"
              value={fmtMoney(owedTo)}
              sub="Saldo de las compras no canceladas"
              icon={<Icon name="clock" size={20} />}
              status={{ kind: 'warn', count: owedTo }}
            >
              <KpiDistribution
                open={openCards}
                label="Saldo por proveedor"
                max={4}
                empty={<KpiEmpty>Ningún proveedor con saldo pendiente</KpiEmpty>}
                note="Suma lo que falta pagar de cada compra no cancelada, agrupado por proveedor."
                items={owedBySupplier.map(([supplier, amount]) => ({
                  key: supplier,
                  label: supplier,
                  count: fmtMoney(amount),
                  value: amount,
                  icon: <Icon name="truck" size={15} />,
                  tooltip: (
                    <ChartTooltip
                      title={`Compras pendientes: ${supplier}`}
                      rows={livePurchases
                        .filter((purchase) => (purchase.supplierName || '-') === supplier)
                        .map((purchase) => ({
                          purchase,
                          balance: outstandingFor(purchase.totalAmount, payments, purchase.id),
                        }))
                        .filter(({ balance }) => balance > 0)
                        .slice(0, 6)
                        .map(({ purchase, balance }) => ({
                          label: purchase.invoiceNumber || fmtDate(purchase.date),
                          value: `${fmtDate(purchase.date)} · ${fmtMoney(balance)}`,
                        }))}
                    />
                  ),
                }))}
              />
            </KpiCard>
          </>
        )}
      </SummaryCards>
      <SuppliersCharts suppliers={suppliers} purchases={purchases} payments={payments} />
      <div className="space-y-3">
        <ListPanelTitle
          title="Proveedores"
          subtitle="Contactos con los que se registran las compras"
        />
        <ListPanel
          toolbar={
            <ListPanelHeader>
              <SearchField
                variant="toolbar"
                placeholder="Buscar proveedores…"
                aria-label="Buscar proveedores"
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
          {suppliers.length === 0 ? (
            <EmptyState
              icon="truck"
              title="Sin proveedores registrados"
              description="Agrega tu primer proveedor para comenzar."
            />
          ) : (
            <>
              <DataTable isEmpty={table.rows.length === 0}>
                <DataHead>
                  <ColumnHeads columns={columns} controls={table} />
                </DataHead>
                <tbody>
                  {pager.rows.map((s) => (
                    <DataRow key={s.id}>
                      <td className={cn(tdCls, 'font-medium')}>
                        {s.name}
                        <DirtyIndicator isDirty={s.pending} />
                      </td>
                      <IdCell>{s.nit || '-'}</IdCell>
                      <td className={tdCls}>{s.contactName || '-'}</td>
                      <td className={tdCls}>{s.phone || '-'}</td>
                      <td className={tdCls}>{s.email || '-'}</td>
                      <td className={tdCls}>{s.address || '-'}</td>
                      <td className={tdCls}>
                        <Badge tone={s.isActive ? 'success' : 'neutral'}>
                          {s.isActive ? 'Activo' : 'Inactivo'}
                        </Badge>
                      </td>
                      <CreatedAtCell value={s.createdAt} />
                      <NoteCell note={s.notes || null} maxWidthClass="max-w-[16rem]" />
                      <td className={tdCls}>
                        <RowActions
                          onEdit={canWrite ? () => setEditing(s) : undefined}
                          onDelete={canDelete ? () => setDeleting(s) : undefined}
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
        <SupplierForm
          initial={EMPTY}
          title="Nuevo proveedor"
          isNew
          createdAt={undefined}
          onClose={() => setCreating(false)}
          onSave={async (draft) => {
            await create(draft)
            showToast(`Proveedor ${draft.name} agregado`)
          }}
        />
      )}

      {editing && (
        <SupplierForm
          initial={toDraft(editing)}
          title="Editar proveedor"
          createdAt={editing.createdAt}
          onClose={() => setEditing(null)}
          onSave={async (draft) => {
            await update(editing.id, draft)
            showToast(`Proveedor ${draft.name} actualizado`)
          }}
        />
      )}

      {deleting && (
        <DeleteConfirmModal
          title="Eliminar proveedor"
          question={
            <>
              ¿Seguro que quieres eliminar a <strong>{deleting.name}</strong> de tus proveedores?
            </>
          }
          guidance="Úsalo solo si lo creaste por error o ya no trabajas con él: las compras registradas con este proveedor se conservan."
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
