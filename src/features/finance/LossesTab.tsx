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
  NoteCell,
  DataHead,
  DataRow,
  DataTable,
  DateCell,
  MoneyCell,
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
import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { cn } from '@/lib/utils'
import { useActiveFacility } from '@/context/facility-context'
import { scopedToFacility } from '@/features/facilities/facilitiesService'
import { db } from '@/lib/db'
import { useLosses } from '@/hooks/useFinance'
import { useRole } from '@/hooks/useRole'
import { FinancePeriodBar } from '@/features/finance/FinancePeriodBar'
import { useFinancePeriod } from '@/features/finance/useFinancePeriod'
import { filterByDateRange } from '@/features/finance/summaryPeriod'
import { FacilityField } from '@/features/finance/FacilityField'
import { KpiCard, KpiDistribution, KpiEmpty } from '@/components/molecules/kpi-card'
import { ChartTooltip } from '@/components/molecules/chart-tooltip'
import { SummaryCards } from '@/components/molecules/summary-cards'
import { Icon } from '@/components/ui/icon'
import { CalcExplainer } from '@/features/finance/CalcExplainer'
import { explainAll } from '@/features/finance/calculationGuide'
import { fmtDate, fmtMoney, fmtNumber, todayISO } from '@/features/finance/format'
import { Field, ModalShell, RowActions, StateMessage, inputCls, tdCls } from '@/features/finance/ui'
import { CustomSelect } from '@/components/shared/form-fields'
import type { LossCause, LossDraft, LossRecord } from '@/features/finance/types'
import { useToast } from '@/hooks/useToast'
import type { TabCreateProps } from '@/features/finance/tabs'
import { LossesCharts } from '@/features/finance/LossesCharts'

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
    notes: '',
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
function useLinkOptions(facilityOverride?: string | null) {
  const { facilityId: activeFacilityId } = useActiveFacility()
  const targetFacility = facilityOverride !== undefined ? facilityOverride : activeFacilityId
  const animals = useLiveQuery(() => db.animals.filter((r) => !r.deleted_at).toArray(), [])
  const batches = useLiveQuery(
    () => db.production_batches.filter((r) => !r.deleted_at && !r.voided_at).toArray(),
    [],
  )
  const supplies = useLiveQuery(() => db.supplies.filter((r) => !r.deleted_at).toArray(), [])

  const build = (
    rows: Array<Record<string, unknown>> | undefined,
    label: (row: Record<string, unknown>) => string,
  ): Option[] => [
    NONE,
    ...scopedToFacility(rows ?? [], targetFacility)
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [animals, batches, supplies, targetFacility],
  )
}

function LossForm({
  initial,
  title,
  isNew = false,
  createdAt,
  onClose,
  onSave,
}: {
  initial: LossDraft
  title: string
  isNew?: boolean
  createdAt?: string
  onClose: () => void
  onSave: (draft: LossDraft) => Promise<void>
}) {
  const [draft, setDraft] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const links = useLinkOptions(draft.facility)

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
          <CustomSelect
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
          <CustomSelect
            id="loss-animal"
            value={draft.animal ?? ''}
            onChange={(v) => set('animal', v || null)}
            options={links.animals}
          />
        </Field>
        <Field id="loss-batch" label="Lote de producción" optional>
          <CustomSelect
            id="loss-batch"
            value={draft.batch ?? ''}
            onChange={(v) => set('batch', v || null)}
            options={links.batches}
          />
        </Field>
        <Field id="loss-supply" label="Insumo" optional>
          <CustomSelect
            id="loss-supply"
            value={draft.supply ?? ''}
            onChange={(v) => set('supply', v || null)}
            options={links.supplies}
          />
        </Field>
        <Field id="loss-created-at" label="Fecha de creación">
          <CreatedAtValue id="loss-created-at" createdAt={createdAt} className={inputCls} />
        </Field>
        <Field id="loss-description" label="Descripción" optional>
          <NotesInput
            id="loss-description"
            rows={3}
            className={inputCls}
            value={draft.description}
            onChange={(e) => set('description', e.target.value)}
          />
        </Field>
        <Field id="loss-notes" label="Notas" optional>
          <NotesInput
            id="loss-notes"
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

function LossesTab({ creating, onCreatingChange }: TabCreateProps) {
  const { losses, loading, error, create, update, remove } = useLosses()
  const showToast = useToast()
  const { canWrite, canDelete } = useRole()
  const { facilityId, facilities } = useActiveFacility()
  const facilityNameOf = (id?: string | null) =>
    (id && facilities.find((f) => f.id === id)?.name) || ''
  const links = useLinkOptions()
  const setCreating = onCreatingChange
  const [editing, setEditing] = useState<LossRecord | null>(null)
  const [deleting, setDeleting] = useState<LossRecord | null>(null)
  const lockOf = useFacilityLock()
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const columns = useMemo(
    () => [
      col<LossRecord>({
        key: 'date',
        label: 'Fecha de la pérdida',
        filter: 'date',
        value: (l) => l.occurredAt,
      }),
      col<LossRecord>({
        key: 'cause',
        label: 'Causa de la pérdida',
        filter: 'list',
        options: Object.keys(CAUSE_LABELS),
        optionLabels: CAUSE_LABELS,
        value: (l) => l.cause,
      }),
      col<LossRecord>({
        key: 'description',
        label: 'Descripción',
        filter: 'text',
        value: (l) => l.description,
      }),
      col<LossRecord>({
        key: 'value',
        label: 'Valor estimado de la pérdida',
        filter: 'number',
        format: 'money',
        value: (l) => l.estimatedValue,
      }),
      col<LossRecord>({
        key: 'quantity',
        label: 'Cantidad perdida',
        filter: 'number',
        rangeDecimals: QTY_DECIMALS,
        value: (l) => l.quantity,
      }),
      col<LossRecord>({
        key: 'linked',
        label: 'Vinculado a',
        filter: 'list',
        value: (l) => linkedLabel(l, links),
      }),
      col<LossRecord>({
        key: 'recordedBy',
        label: 'Responsable',
        filter: 'list',
        value: (l) => l.recordedByName,
      }),
      col<LossRecord>({
        key: 'sede',
        label: 'Sede',
        filter: 'list',
        value: (l) => facilityNameOf(l.facility),
      }),
      col<LossRecord>({
        key: 'createdAt',
        label: 'Fecha de creación',
        filter: 'date',
        value: (l) => l.createdAt,
      }),
      notesCol<LossRecord>('notas', (l) => l.notes, 'Notas de la pérdida'),
      plainCol<LossRecord>('acciones', 'Acciones', 'right'),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [links, facilities],
  )
  const periodFilter = useFinancePeriod('month')
  const filteredLosses = useMemo(
    () => filterByDateRange(losses, (l) => l.occurredAt, periodFilter.range),
    [losses, periodFilter.range],
  )
  const [query, setQuery] = useState('')
  const searched = useMemo(
    () => searchRows(filteredLosses, query, columnSearchText(columns)),
    [filteredLosses, query, columns],
  )
  const table = useTableControls(searched, columns, {}, { key: 'date', dir: 'desc' })
  const pager = usePagination(table.rows, [query, table.filters, periodFilter.range])

  const total = filteredLosses.reduce((sum, l) => sum + l.estimatedValue, 0)

  const confirmDelete = async () => {
    if (!deleting) return
    setDeleteBusy(true)
    setDeleteError(null)
    try {
      await remove(deleting.id)
      setDeleting(null)
      showToast(`Pérdida por ${CAUSE_LABELS[deleting.cause].toLowerCase()} eliminada`)
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : String(e))
    } finally {
      setDeleteBusy(false)
    }
  }

  if (loading) return <TableSkeleton rows={5} label="Cargando pérdidas…" />
  if (error)
    return <StateMessage tone="error">No se pudieron cargar las pérdidas: {error}</StateMessage>

  const { suffix, inPeriod } = periodFilter
  const byCause = [
    ...filteredLosses
      .reduce(
        (acc, l) => acc.set(l.cause, (acc.get(l.cause) ?? 0) + l.estimatedValue),
        new Map<LossCause, number>(),
      )
      .entries(),
  ].sort((x, y) => y[1] - x[1])
  const countByCause = [
    ...filteredLosses
      .reduce(
        (acc, l) => acc.set(l.cause, (acc.get(l.cause) ?? 0) + 1),
        new Map<LossCause, number>(),
      )
      .entries(),
  ].sort((x, y) => y[1] - x[1])

  return (
    <div className="space-y-6">
      <FinancePeriodBar ariaLabel="Período de pérdidas" {...periodFilter.barProps} />
      <SummaryCards columns={2}>
        {(openCards) => (
          <>
            <KpiCard
              label={`Pérdidas ${suffix}`}
              value={fmtMoney(total)}
              sub={
                filteredLosses.length
                  ? `${filteredLosses.length} registro(s) ${inPeriod}`
                  : `Sin pérdidas ${inPeriod}`
              }
              icon={<Icon name="triangle-alert" size={20} />}
              status={{ kind: 'alert', count: total }}
            >
              <KpiDistribution
                open={openCards}
                label="Pérdidas por causa"
                empty={<KpiEmpty>Ninguna pérdida registrada {inPeriod}</KpiEmpty>}
                items={byCause.map(([cause, amount]) => ({
                  key: cause,
                  label: CAUSE_LABELS[cause] ?? cause,
                  count: fmtMoney(amount),
                  value: amount,
                  icon: <Icon name="triangle-alert" size={15} />,
                  chipClass: 'bg-danger-100 text-danger-foreground',
                  barClass: 'bg-danger',
                  tooltip: (
                    <ChartTooltip
                      title={`Registros: ${CAUSE_LABELS[cause] ?? cause}`}
                      rows={filteredLosses
                        .filter((loss) => loss.cause === cause)
                        .sort((a, b) => b.estimatedValue - a.estimatedValue)
                        .slice(0, 6)
                        .map((loss) => ({
                          label: loss.description || 'Pérdida sin descripción',
                          value: `${fmtDate(loss.occurredAt)} · ${fmtMoney(loss.estimatedValue)}`,
                        }))}
                    />
                  ),
                }))}
              />
              <CalcExplainer items={explainAll(['perdida-valor'], 'profesional')} />
            </KpiCard>
            <KpiCard
              label={`Registros ${suffix}`}
              value={fmtNumber(filteredLosses.length)}
              sub={
                filteredLosses.length
                  ? `Promedio ${fmtMoney(total / filteredLosses.length)} por registro`
                  : `Sin pérdidas ${inPeriod}`
              }
              icon={<Icon name="list" size={20} />}
              status={{ kind: 'info', count: filteredLosses.length }}
            >
              <KpiDistribution
                open={openCards}
                label="Registros por causa"
                empty={<KpiEmpty>Ningún registro de pérdida {inPeriod}</KpiEmpty>}
                note="Cuenta cada pérdida registrada en el período según su causa, sin importar su valor."
                items={countByCause.map(([cause, count]) => ({
                  key: cause,
                  label: CAUSE_LABELS[cause] ?? cause,
                  count: fmtNumber(count),
                  value: count,
                  icon: <Icon name="list" size={15} />,
                  tooltip: (
                    <ChartTooltip
                      title={`Pérdidas: ${CAUSE_LABELS[cause] ?? cause}`}
                      rows={filteredLosses
                        .filter((loss) => loss.cause === cause)
                        .slice(0, 6)
                        .map((loss) => ({
                          label: loss.description || 'Pérdida sin descripción',
                          value: `${fmtDate(loss.occurredAt)} · ${fmtMoney(loss.estimatedValue)}`,
                        }))}
                    />
                  ),
                }))}
              />
            </KpiCard>
          </>
        )}
      </SummaryCards>
      <LossesCharts losses={filteredLosses} {...periodFilter.chartProps} />
      <div className="space-y-3">
        <ListPanelTitle
          title={`Pérdidas ${suffix}`}
          subtitle={
            filteredLosses.length
              ? `${filteredLosses.length} registro(s) ${inPeriod} · ${fmtMoney(total)} en total`
              : `Sin pérdidas ${inPeriod}. Registro de pérdidas por enfermedad, mortalidad, desperdicio, robo o clima.`
          }
        />
        <ListPanel
          toolbar={
            <ListPanelHeader>
              <SearchField
                variant="toolbar"
                placeholder="Buscar pérdidas…"
                aria-label="Buscar pérdidas"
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
          {filteredLosses.length === 0 ? (
            <EmptyState
              icon="trending-down"
              title={`Sin pérdidas ${inPeriod}`}
              description={
                losses.length === 0
                  ? 'Agrega tu primera pérdida para comenzar.'
                  : 'No hay pérdidas registradas para el período seleccionado.'
              }
            />
          ) : (
            <>
              <DataTable isEmpty={table.rows.length === 0}>
                <DataHead>
                  <ColumnHeads columns={columns} controls={table} />
                </DataHead>
                <tbody>
                  {pager.rows.map((l) => (
                    <DataRow key={l.id} lock={lockOf(l.facility)}>
                      <DateCell value={fmtDate(l.occurredAt)} className="text-foreground" />
                      <td className={cn(tdCls, 'font-medium')}>
                        {CAUSE_LABELS[l.cause] ?? l.cause}
                        <DirtyIndicator isDirty={l.pending} />
                      </td>
                      <td className={cn(tdCls, 'max-w-[16rem] break-words')}>
                        {l.description || '-'}
                      </td>
                      <MoneyCell value={fmtMoney(l.estimatedValue)} tone="expense" />
                      <QtyCell
                        value={l.quantity === null ? '-' : fmtNumber(l.quantity)}
                        className="font-normal"
                      />
                      <td className={tdCls}>
                        <LinkedTo loss={l} links={links} />
                      </td>
                      <td className={tdCls}>{l.recordedByName || '-'}</td>
                      <td className={tdCls}>{facilityNameOf(l.facility) || '-'}</td>
                      <CreatedAtCell value={l.createdAt} />
                      <NoteCell note={l.notes || null} maxWidthClass="max-w-[16rem]" />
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
        </ListPanel>
      </div>

      {creating && (
        <LossForm
          initial={emptyDraft(facilityId)}
          title="Nueva pérdida"
          isNew
          createdAt={undefined}
          onClose={() => setCreating(false)}
          onSave={async (draft) => {
            await create(draft)
            showToast(`Pérdida por ${CAUSE_LABELS[draft.cause].toLowerCase()} registrada`)
          }}
        />
      )}

      {editing && (
        <LossForm
          initial={toDraft(editing)}
          title="Editar pérdida"
          createdAt={editing.createdAt}
          onClose={() => setEditing(null)}
          onSave={async (draft) => {
            await update(editing.id, draft)
            showToast(`Pérdida por ${CAUSE_LABELS[draft.cause].toLowerCase()} actualizada`)
          }}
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
    </div>
  )
}

export { LossesTab }
