import { SearchField } from '@/components/molecules/search-field'
import { ClearFiltersButton } from '@/components/molecules/module-actions'
import { ListPanel, ListPanelHeader, ListPanelTitle } from '@/components/shared/ListPanel'
import { Pagination } from '@/components/shared/Pagination'
import { usePagination } from '@/hooks/usePagination'
import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import { EmptyState } from '@/components/molecules/empty-state'
import { ColumnHeads, DataHead, DataRow, DataTable } from '@/components/shared/DataTable'
import {
  col,
  columnSearchText,
  plainCol,
  searchRows,
  useTableControls,
} from '@/components/shared/useTableControls'
import { DeleteConfirmModal } from '@/components/molecules/delete-confirm-modal'
import { TableSkeleton } from '@/components/ui/skeleton'
import { FormGrid } from '@/components/molecules/form-grid'
import { isMissing, requiredMessage } from '@/lib/requiredFields'
import { useMemo, useState } from 'react'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { usePurchases, useSuppliers } from '@/hooks/useFinance'
import { usePayments } from '@/hooks/useMoneyRecords'
import { SuppliersCharts } from './SuppliersCharts'
import { useRole } from '@/hooks/useRole'
import { CalcExplainer } from './CalcExplainer'
import { explainAll } from './calculationGuide'
import { Field, ModalShell, RowActions, StateMessage, inputCls, tdCls } from './ui'
import type { Supplier, SupplierDraft } from './types'
import { useToast } from '@/hooks/useToast'
import type { TabCreateProps } from './tabs'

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
  onClose,
  onSave,
}: {
  initial: SupplierDraft
  title: string
  isNew?: boolean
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
            value={draft.nit}
            onChange={(e) => set('nit', e.target.value)}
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
          <input
            id="supplier-phone"
            className={inputCls}
            value={draft.phone}
            onChange={(e) => set('phone', e.target.value)}
          />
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
      </FormGrid>

      <Field id="supplier-notes" label="Notas" optional>
        <textarea
          id="supplier-notes"
          rows={3}
          className={cn(inputCls, 'h-auto py-2 resize-y')}
          value={draft.notes}
          onChange={(e) => set('notes', e.target.value)}
        />
      </Field>

      <Checkbox
        checked={draft.isActive}
        onCheckedChange={(checked) => set('isActive', checked)}
        label="Proveedor activo"
      />
    </ModalShell>
  )
}

export function SuppliersTab({ creating, onCreatingChange }: TabCreateProps) {
  const { suppliers, loading, error, create, update, remove } = useSuppliers()
  const { purchases } = usePurchases()
  const { payments } = usePayments()
  const showToast = useToast()
  const { canWrite, canDelete } = useRole()
  const setCreating = onCreatingChange
  const [editing, setEditing] = useState<Supplier | null>(null)
  const [deleting, setDeleting] = useState<Supplier | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const columns = useMemo(
    () => [
      col<Supplier>({ key: 'name', label: 'Nombre', filter: 'text', value: (s) => s.name }),
      col<Supplier>({ key: 'nit', label: 'NIT', filter: 'text', value: (s) => s.nit }),
      col<Supplier>({
        key: 'contact',
        label: 'Contacto',
        filter: 'text',
        value: (s) => s.contactName,
      }),
      col<Supplier>({ key: 'phone', label: 'Teléfono', filter: 'digits', value: (s) => s.phone }),
      col<Supplier>({ key: 'email', label: 'Correo', filter: 'text', value: (s) => s.email }),
      col<Supplier>({
        key: 'address',
        label: 'Dirección',
        filter: 'text',
        value: (s) => s.address,
      }),
      col<Supplier>({
        key: 'status',
        label: 'Estado',
        filter: 'list',
        options: ['Activo', 'Inactivo'],
        value: (s) => (s.isActive ? 'Activo' : 'Inactivo'),
      }),
      plainCol<Supplier>('notas', 'Notas'),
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

  return (
    <div className="space-y-6">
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
          <CalcExplainer
            items={explainAll(['proveedores'], 'profesional')}
            className="border-b border-border px-5 py-2"
          />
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
                      <td className={tdCls}>{s.nit || '-'}</td>
                      <td className={tdCls}>{s.contactName || '-'}</td>
                      <td className={tdCls}>{s.phone || '-'}</td>
                      <td className={tdCls}>{s.email || '-'}</td>
                      <td className={tdCls}>{s.address || '-'}</td>
                      <td className={tdCls}>
                        <Badge tone={s.isActive ? 'success' : 'neutral'}>
                          {s.isActive ? 'Activo' : 'Inactivo'}
                        </Badge>
                      </td>
                      <td className={cn(tdCls, 'max-w-[16rem] break-words')}>{s.notes || '-'}</td>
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
