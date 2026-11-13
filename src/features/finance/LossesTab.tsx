import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import { EmptyState } from '@/components/molecules/empty-state'
import {
  ColumnHeads,
  DataHead,
  DataRow,
  DataTable,
  FilterBackdrop,
} from '@/components/shared/DataTable'
import { col, plainCol, useTableControls } from '@/components/shared/useTableControls'
import { DeleteConfirmModal } from '@/components/molecules/delete-confirm-modal'
import { TableSkeleton } from '@/components/ui/skeleton'
import { useFacilityLock } from '@/hooks/useFacilityLock'
import { blocks } from '@/lib/facilityLock'
import { FormGrid } from '@/components/molecules/form-grid'
import { QTY_DECIMALS } from '@/lib/quantity'
import { isMissing, requiredMessage } from '@/lib/requiredFields'
import { SectionCard } from '@/components/molecules/section-card'
import { NumberValueInput } from '@/components/ui/number-input'
import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { useActiveFacility } from '@/context/facility-context'
import { db } from '@/lib/db'
import { useLosses } from '@/hooks/useFinance'
import { useRole } from '@/hooks/useRole'
import { FacilityField } from './FacilityField'
import { CalcExplainer } from './CalcExplainer'
import { explainAll } from './calculationGuide'
import { fmtDate, fmtMoney, fmtNumber, todayISO } from './format'
import { Field, ModalShell, RowActions, SelectNative, StateMessage, inputCls, tdCls } from './ui'
import type { LossCause, LossDraft, LossRecord } from './types'

const CAUSE_LABELS: Record<LossCause, string> = {
  enfermedad: 'Enfermedad',
  mortalidad: 'Mortalidad',
  desperdicio: 'Desperdicio',
  robo: 'Robo',
  clima: 'Clima',
  otro: 'Otro',
}

function emptyDraft(facilityId: string | null): LossDraft {
  return {
    cause: 'enfermedad',
    // Starts on the facility active in the header; the form lets the user pick
    // another. null (consolidated view) leaves the loss unassigned.
    facility: facilityId,
    description: '',
    estimatedValue: 0,
    occurredAt: todayISO(),
    animal: null,
    batch: null,
    supply: null,
    quantity: null,
  }
}

function toDraft(l: LossRecord): LossDraft {
  const { id: _id, recordedByName: _recordedByName, createdAt: _createdAt, ...draft } = l
  return draft
}

type Option = { value: string; label: string }

const NONE: Option = { value: '', label: 'Ninguno' }

/** Option lists for the optional links come from the local (offline) mirror. */
function useLinkOptions() {
  const animals = useLiveQuery(() => db.animals.filter((r) => !r.deleted_at).toArray(), [])
  const batches = useLiveQuery(
    () => db.production_batches.filter((r) => !r.deleted_at).toArray(),
    [],
  )
  const supplies = useLiveQuery(() => db.supplies.filter((r) => !r.deleted_at).toArray(), [])

  const build = (
    rows: Array<Record<string, unknown>> | undefined,
    label: (row: Record<string, unknown>) => string,
  ): Option[] => [
    NONE,
    ...(rows ?? [])
      .map((row) => ({ value: String(row.id), label: label(row) }))
      .sort((a, b) => a.label.localeCompare(b.label)),
  ]

  return useMemo(
    () => ({
      animals: build(animals, (r) => {
        const code = r.code ? ` (${String(r.code)})` : ''
        return `${String(r.name ?? r.id)}${code}`
      }),
      batches: build(batches, (r) => String(r.batch_code ?? r.id)),
      supplies: build(supplies, (r) => String(r.name ?? r.id)),
    }),
    [animals, batches, supplies],
  )
}

function LossForm({
  initial,
  title,
  isNew = false,
  onClose,
  onSave,
}: {
  initial: LossDraft
  title: string
  isNew?: boolean
  onClose: () => void
  onSave: (draft: LossDraft) => Promise<void>
}) {
  const [draft, setDraft] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const links = useLinkOptions()

  const set = <K extends keyof LossDraft>(key: K, value: LossDraft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }))

  const submit = async () => {
    if (!draft.occurredAt) {
      setError('La fecha de la pérdida es obligatoria.')
      return
    }
    if (isMissing(draft.quantity, initial.quantity, !isNew)) {
      setError(requiredMessage('Cantidad'))
      return
    }
    if (!(draft.estimatedValue > 0)) {
      setError('El valor estimado debe ser mayor a cero.')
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
      icon="trending-down"
      onClose={onClose}
      onSubmit={submit}
      saving={saving}
      error={error}
    >
      <FormGrid>
        <Field id="loss-cause" label="Causa" required>
          <SelectNative
            id="loss-cause"
            value={draft.cause}
            onChange={(v) => set('cause', v as LossCause)}
            options={Object.entries(CAUSE_LABELS).map(([value, label]) => ({ value, label }))}
          />
        </Field>
        <Field id="loss-date" label="Fecha" required>
          <input
            id="loss-date"
            type="date"
            className={inputCls}
            value={draft.occurredAt}
            onChange={(e) => set('occurredAt', e.target.value)}
          />
        </Field>
        <Field id="loss-value" label="Valor estimado" required>
          <NumberValueInput
            bare
            id="loss-value"
            className={inputCls}
            value={draft.estimatedValue || null}
            onValueChange={(n) => set('estimatedValue', n ?? 0)}
          />
        </Field>
        <FacilityField
          id="loss-facility"
          value={draft.facility}
          initial={initial.facility}
          isNew={isNew}
          onChange={(v) => set('facility', v)}
        />
        <Field id="loss-quantity" label="Cantidad" required>
          <NumberValueInput
            bare
            id="loss-quantity"
            className={inputCls}
            decimals={QTY_DECIMALS}
            value={draft.quantity}
            onValueChange={(n) => set('quantity', n)}
          />
        </Field>
        <Field id="loss-animal" label="Animal" optional>
          <SelectNative
            id="loss-animal"
            value={draft.animal ?? ''}
            onChange={(v) => set('animal', v || null)}
            options={links.animals}
          />
        </Field>
        <Field id="loss-batch" label="Lote de producción" optional>
          <SelectNative
            id="loss-batch"
            value={draft.batch ?? ''}
            onChange={(v) => set('batch', v || null)}
            options={links.batches}
          />
        </Field>
        <Field id="loss-supply" label="Insumo" optional>
          <SelectNative
            id="loss-supply"
            value={draft.supply ?? ''}
            onChange={(v) => set('supply', v || null)}
            options={links.supplies}
          />
        </Field>
      </FormGrid>

      <Field id="loss-description" label="Descripción" optional>
        <textarea
          id="loss-description"
          rows={3}
          className={cn(inputCls, 'h-auto py-2 resize-y')}
          value={draft.description}
          onChange={(e) => set('description', e.target.value)}
        />
      </Field>
    </ModalShell>
  )
}

/** What a loss is tied to (animal, batch, supply), as the Vinculado a column shows it. */
function linkedLabel(loss: LossRecord, links: ReturnType<typeof useLinkOptions>): string {
  return [
    loss.animal && links.animals.find((o) => o.value === loss.animal)?.label,
    loss.batch && links.batches.find((o) => o.value === loss.batch)?.label,
    loss.supply && links.supplies.find((o) => o.value === loss.supply)?.label,
  ]
    .filter(Boolean)
    .join(' · ')
}

function LinkedTo({ loss, links }: { loss: LossRecord; links: ReturnType<typeof useLinkOptions> }) {
  const label = linkedLabel(loss, links)
  if (!label) return <span className="text-muted-foreground">-</span>
  return <span>{label}</span>
}

export function LossesTab() {
  const { losses, loading, error, create, update, remove } = useLosses()
  const { canWrite, canDelete } = useRole()
  const { facilityId } = useActiveFacility()
  const links = useLinkOptions()
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<LossRecord | null>(null)
  const [deleting, setDeleting] = useState<LossRecord | null>(null)
  const lockOf = useFacilityLock()
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const columns = useMemo(
    () => [
      col<LossRecord>({
        key: 'date',
        label: 'Fecha',
        filter: 'daterange',
        value: (l) => l.occurredAt,
      }),
      col<LossRecord>({
        key: 'cause',
        label: 'Causa',
        filter: 'multi',
        options: Object.keys(CAUSE_LABELS),
        optionLabels: CAUSE_LABELS,
        value: (l) => l.cause,
      }),
      col<LossRecord>({
        key: 'value',
        label: 'Valor estimado',
        filter: 'range',
        rangeDecimals: 2,
        value: (l) => l.estimatedValue,
      }),
      col<LossRecord>({
        key: 'quantity',
        label: 'Cantidad',
        filter: 'range',
        rangeDecimals: QTY_DECIMALS,
        value: (l) => l.quantity,
      }),
      col<LossRecord>({
        key: 'linked',
        label: 'Vinculado a',
        filter: 'text',
        value: (l) => linkedLabel(l, links),
      }),
      col<LossRecord>({
        key: 'recordedBy',
        label: 'Registró',
        filter: 'multi',
        value: (l) => l.recordedByName,
      }),
      plainCol<LossRecord>('acciones', 'Acciones', 'right'),
    ],
    [links],
  )
  const table = useTableControls(losses, columns, {}, { key: 'date', dir: 'desc' })

  const total = losses.reduce((sum, l) => sum + l.estimatedValue, 0)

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

  if (loading) return <TableSkeleton rows={5} label="Cargando pérdidas…" />
  if (error)
    return <StateMessage tone="error">No se pudieron cargar las pérdidas: {error}</StateMessage>

  return (
    <>
      <SectionCard
        className="overflow-hidden"
        title="Pérdidas"
        subtitle={
          losses.length
            ? `${losses.length} registro(s) · ${fmtMoney(total)} en total`
            : 'Registro de pérdidas por enfermedad, mortalidad, desperdicio, robo o clima'
        }
        action={
          canWrite && (
            <Button
              size="sm"
              iconLeft={<Icon name="trending-down" size={14} />}
              onClick={() => setCreating(true)}
            >
              Nueva pérdida
            </Button>
          )
        }
      >
        <CalcExplainer
          items={explainAll(['perdida-valor'], 'enterprise')}
          className="border-b border-border px-5 py-2"
        />
        {losses.length === 0 ? (
          <EmptyState
            icon="trending-down"
            title="Sin pérdidas registradas"
            description="Agrega tu primera pérdida para comenzar."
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
                    <td colSpan={7}>
                      <EmptyState icon="search-x" title="Sin resultados" filtered />
                    </td>
                  </tr>
                )}
                {table.rows.map((l) => (
                  <DataRow key={l.id} lock={lockOf(l.facility)}>
                    <td className={tdCls}>{fmtDate(l.occurredAt)}</td>
                    <td className={cn(tdCls, 'font-medium')}>
                      {CAUSE_LABELS[l.cause] ?? l.cause}
                      <DirtyIndicator isDirty={l.pending} />
                    </td>
                    <td
                      className={cn(
                        tdCls,
                        'text-right tabular-nums font-semibold text-destructive-900',
                      )}
                    >
                      {fmtMoney(l.estimatedValue)}
                    </td>
                    <td className={cn(tdCls, 'text-right tabular-nums')}>
                      {l.quantity === null ? '-' : fmtNumber(l.quantity)}
                    </td>
                    <td className={tdCls}>
                      <LinkedTo loss={l} links={links} />
                    </td>
                    <td className={tdCls}>{l.recordedByName || '-'}</td>
                    <td className={tdCls}>
                      <RowActions
                        onEdit={
                          canWrite && !blocks(lockOf(l.facility), 'edit')
                            ? () => setEditing(l)
                            : undefined
                        }
                        onDelete={
                          canDelete && !blocks(lockOf(l.facility), 'delete')
                            ? () => setDeleting(l)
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
        <LossForm
          initial={emptyDraft(facilityId)}
          title="Nueva pérdida"
          isNew
          onClose={() => setCreating(false)}
          onSave={create}
        />
      )}

      {editing && (
        <LossForm
          initial={toDraft(editing)}
          title="Editar pérdida"
          onClose={() => setEditing(null)}
          onSave={(draft) => update(editing.id, draft)}
        />
      )}

      {deleting && (
        <DeleteConfirmModal
          title="Eliminar pérdida"
          question={
            <>
              ¿Seguro que quieres eliminar la pérdida por{' '}
              <strong>{CAUSE_LABELS[deleting.cause]}</strong> de{' '}
              <strong>{fmtMoney(deleting.estimatedValue)}</strong>?
            </>
          }
          guidance="Úsalo solo si la registraste por error: también quita su valor del estado de resultados."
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
