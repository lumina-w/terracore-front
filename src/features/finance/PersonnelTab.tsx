import { SearchField } from '@/components/molecules/search-field'
import { ClearFiltersButton } from '@/components/molecules/module-actions'
import { ListPanel, ListPanelHeader, ListPanelTitle } from '@/components/shared/ListPanel'
import { Pagination } from '@/components/shared/Pagination'
import { usePagination } from '@/hooks/usePagination'
import { useMemo, useState } from 'react'
import { EmptyState } from '@/components/molecules/empty-state'
import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import {
  ColumnHeads,
  DataHead,
  DataRow,
  DataTable,
  NoResultsRow,
} from '@/components/shared/DataTable'
import {
  col,
  columnSearchText,
  plainCol,
  searchRows,
  useTableControls,
} from '@/components/shared/useTableControls'
import { DeleteConfirmModal } from '@/components/molecules/delete-confirm-modal'
import { FormGrid } from '@/components/molecules/form-grid'
import { Notice } from '@/components/molecules/notice'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { NumberValueInput } from '@/components/ui/number-input'
import { TableSkeleton } from '@/components/ui/skeleton'
import { useActiveFacility } from '@/context/facility-context'
import { useFacilityLock } from '@/hooks/useFacilityLock'
import { useExpenses, useWorkLogs, useWorkers } from '@/hooks/useMoneyRecords'
import { useRole } from '@/hooks/useRole'
import { useUsuarios } from '@/hooks/useUsuarios'
import { useExpenseLinks } from './useRecordLinks'
import { blocks } from '@/lib/facilityLock'
import { cn } from '@/lib/utils'
import { FacilityField } from './FacilityField'
import { fmtDate, fmtMoney, fmtNumber, todayISO } from './format'
import {
  PERSONNEL_CATEGORIES,
  WORKER_PAY_TYPE_LABEL,
  type WorkLog,
  type WorkLogDraft,
  type Worker,
  type WorkerDraft,
  type WorkerPayType,
} from './moneyTypes'
import { Field, ModalShell, RowActions, inputCls, tdCls } from './ui'
import { CustomSelect } from '@/components/shared/form-fields'
import { useToast } from '@/hooks/useToast'
import type { TabCreateProps } from './tabs'
import { PersonnelCharts } from './PersonnelCharts'

function emptyWorker(facilityId: string | null): WorkerDraft {
  return {
    name: '',
    facility: facilityId,
    document: '',
    phone: '',
    user: null,
    payType: 'jornal',
    rate: null,
    isActive: true,
    notes: '',
  }
}

function emptyLog(facilityId: string | null, worker = ''): WorkLogDraft {
  return {
    worker,
    facility: facilityId,
    date: todayISO(),
    hours: 0,
    activity: '',
    batch: null,
    healthEvent: null,
    notes: '',
  }
}

/** The team accounts a worker can be linked to (the last list seen offline). */
function useUserOptions() {
  const { usuarios } = useUsuarios()
  return useMemo(
    () => usuarios.map((u) => ({ value: u._uuid, label: u.nombre || u.correo || u.id })),
    [usuarios],
  )
}

function WorkerForm({
  initial,
  title,
  isNew = false,
  onClose,
  onSave,
}: {
  initial: WorkerDraft
  title: string
  isNew?: boolean
  onClose: () => void
  onSave: (d: WorkerDraft) => Promise<void>
}) {
  const [draft, setDraft] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const users = useUserOptions()
  const set = <K extends keyof WorkerDraft>(key: K, value: WorkerDraft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }))

  const submit = async () => {
    if (!draft.name.trim()) return setError('El nombre es obligatorio.')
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
      icon="hard-hat"
      onClose={onClose}
      onSubmit={submit}
      saving={saving}
      error={error}
    >
      <FormGrid>
        <Field id="worker-name" label="Nombre" required>
          <input
            id="worker-name"
            className={inputCls}
            value={draft.name}
            onChange={(e) => set('name', e.target.value)}
          />
        </Field>
        <Field id="worker-pay" label="Forma de pago" required>
          <CustomSelect
            id="worker-pay"
            value={draft.payType}
            onChange={(v) => set('payType', v as WorkerPayType)}
            options={Object.entries(WORKER_PAY_TYPE_LABEL).map(([value, label]) => ({
              value,
              label,
            }))}
          />
        </Field>
        <Field id="worker-rate" label="Pago acordado" optional>
          <NumberValueInput
            bare
            id="worker-rate"
            className={inputCls}
            value={draft.rate}
            onValueChange={(n) => set('rate', n)}
          />
        </Field>
        <Field id="worker-document" label="Documento" optional>
          <input
            id="worker-document"
            className={inputCls}
            value={draft.document}
            onChange={(e) => set('document', e.target.value)}
          />
        </Field>
        <Field id="worker-phone" label="Teléfono" optional>
          <input
            id="worker-phone"
            className={inputCls}
            value={draft.phone}
            onChange={(e) => set('phone', e.target.value)}
          />
        </Field>
        <Field id="worker-user" label="Cuenta en TerraCore" optional>
          <CustomSelect
            id="worker-user"
            value={draft.user ?? ''}
            onChange={(v) => set('user', v || null)}
            options={[{ value: '', label: 'Sin cuenta' }, ...users]}
          />
        </Field>
        <FacilityField
          id="worker-facility"
          value={draft.facility}
          initial={initial.facility}
          isNew={isNew}
          onChange={(v) => set('facility', v)}
        />
        <Field id="worker-active" label="Estado">
          <CustomSelect
            id="worker-active"
            value={draft.isActive ? 'si' : 'no'}
            onChange={(v) => set('isActive', v === 'si')}
            options={[
              { value: 'si', label: 'Activo' },
              { value: 'no', label: 'Inactivo' },
            ]}
          />
        </Field>
      </FormGrid>
      <Field id="worker-notes" label="Notas" optional>
        <textarea
          id="worker-notes"
          rows={2}
          className={cn(inputCls, 'h-auto py-2 resize-y')}
          value={draft.notes}
          onChange={(e) => set('notes', e.target.value)}
        />
      </Field>
    </ModalShell>
  )
}

function WorkLogForm({
  initial,
  title,
  isNew = false,
  workers,
  onClose,
  onSave,
}: {
  initial: WorkLogDraft
  title: string
  isNew?: boolean
  workers: Worker[]
  onClose: () => void
  onSave: (d: WorkLogDraft) => Promise<void>
}) {
  const [draft, setDraft] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof WorkLogDraft>(key: K, value: WorkLogDraft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }))

  const submit = async () => {
    if (!draft.worker) return setError('Elige el trabajador.')
    if (!draft.activity.trim()) return setError('La actividad es obligatoria.')
    if (!(draft.hours > 0) || draft.hours > 24) return setError('Las horas van de más de 0 a 24.')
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
      icon="clock"
      onClose={onClose}
      onSubmit={submit}
      saving={saving}
      error={error}
    >
      <FormGrid>
        <Field id="log-worker" label="Trabajador" required>
          <CustomSelect
            id="log-worker"
            value={draft.worker}
            onChange={(v) => set('worker', v)}
            options={[
              { value: '', label: 'Elige…' },
              ...workers.map((w) => ({ value: w.id, label: w.name })),
            ]}
          />
        </Field>
        <Field id="log-date" label="Fecha" required>
          <input
            id="log-date"
            type="date"
            className={inputCls}
            value={draft.date}
            onChange={(e) => set('date', e.target.value)}
          />
        </Field>
        <Field id="log-hours" label="Horas" required>
          <NumberValueInput
            bare
            id="log-hours"
            className={inputCls}
            value={draft.hours || null}
            onValueChange={(n) => set('hours', n ?? 0)}
          />
        </Field>
        <Field id="log-activity" label="Actividad" required>
          <input
            id="log-activity"
            className={inputCls}
            value={draft.activity}
            onChange={(e) => set('activity', e.target.value)}
          />
        </Field>
        <FacilityField
          id="log-facility"
          value={draft.facility}
          initial={initial.facility}
          isNew={isNew}
          onChange={(v) => set('facility', v)}
        />
      </FormGrid>
      <Field id="log-notes" label="Notas" optional>
        <textarea
          id="log-notes"
          rows={2}
          className={cn(inputCls, 'h-auto py-2 resize-y')}
          value={draft.notes}
          onChange={(e) => set('notes', e.target.value)}
        />
      </Field>
    </ModalShell>
  )
}

export function PersonnelTab({ creating, onCreatingChange }: TabCreateProps) {
  const workersApi = useWorkers()
  const logsApi = useWorkLogs()
  const { expenses } = useExpenses()
  const showToast = useToast()
  const { canWrite, canDelete } = useRole()
  const { facilityId, facilities } = useActiveFacility()
  const facilityNameOf = (id?: string | null) =>
    (id && facilities.find((f) => f.id === id)?.name) || ''
  const userOptions = useUserOptions()
  const userName = useMemo(() => new Map(userOptions.map((u) => [u.value, u.label])), [userOptions])
  const links = useExpenseLinks()
  const batchLabel = useMemo(
    () => new Map(links.batches.map((b) => [b.value, b.label])),
    [links.batches],
  )
  const eventLabel = useMemo(
    () => new Map(links.events.map((ev) => [ev.value, ev.label])),
    [links.events],
  )
  const lockOf = useFacilityLock()
  const [workerForm, setWorkerForm] = useState<{ id?: string; draft: WorkerDraft } | null>(null)
  const [logForm, setLogForm] = useState<{ id?: string; draft: WorkLogDraft } | null>(null)
  const [deleting, setDeleting] = useState<
    { kind: 'worker'; row: Worker } | { kind: 'log'; row: WorkLog } | null
  >(null)
  const [busy, setBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const { workers } = workersApi
  const name = useMemo(() => new Map(workers.map((w) => [w.id, w.name])), [workers])
  const paidTo = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of expenses) {
      if (e.worker && PERSONNEL_CATEGORIES.includes(e.category)) {
        m.set(e.worker, (m.get(e.worker) ?? 0) + e.amount)
      }
    }
    return m
  }, [expenses])
  const hoursOf = useMemo(() => {
    const m = new Map<string, number>()
    for (const l of logsApi.workLogs) m.set(l.worker, (m.get(l.worker) ?? 0) + l.hours)
    return m
  }, [logsApi.workLogs])

  const workerColumns = useMemo(
    () => [
      col<Worker>({ key: 'name', label: 'Nombre', filter: 'text', value: (w) => w.name }),
      col<Worker>({
        key: 'document',
        label: 'Documento',
        filter: 'text',
        value: (w) => w.document,
      }),
      col<Worker>({ key: 'phone', label: 'Teléfono', filter: 'digits', value: (w) => w.phone }),
      col<Worker>({
        key: 'pay',
        label: 'Forma de pago',
        filter: 'list',
        options: Object.keys(WORKER_PAY_TYPE_LABEL),
        optionLabels: WORKER_PAY_TYPE_LABEL,
        value: (w) => w.payType,
      }),
      col<Worker>({
        key: 'rate',
        label: 'Pago acordado',
        filter: 'number',
        format: 'money',
        value: (w) => w.rate ?? null,
      }),
      col<Worker>({
        key: 'account',
        label: 'Cuenta',
        filter: 'list',
        value: (w) => (w.user ? (userName.get(w.user) ?? 'Con cuenta') : 'Sin cuenta'),
      }),
      col<Worker>({
        key: 'hours',
        label: 'Horas',
        filter: 'number',
        rangeDecimals: 2,
        value: (w) => hoursOf.get(w.id) ?? 0,
      }),
      col<Worker>({
        key: 'paid',
        label: 'Gastos de personal',
        filter: 'number',
        format: 'money',
        value: (w) => paidTo.get(w.id) ?? 0,
      }),
      col<Worker>({
        key: 'status',
        label: 'Estado',
        filter: 'list',
        value: (w) => (w.isActive ? 'Activo' : 'Inactivo'),
      }),
      col<Worker>({
        key: 'sede',
        label: 'Sede',
        filter: 'list',
        value: (w) => facilityNameOf(w.facility),
      }),
      plainCol<Worker>('notas', 'Notas'),
      plainCol<Worker>('acciones', 'Acciones', 'right'),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hoursOf, paidTo, userName, facilities],
  )
  const [queryWorkers, setQueryWorkers] = useState('')
  const searchedWorkers = useMemo(
    () => searchRows(workers, queryWorkers, columnSearchText(workerColumns)),
    [workers, queryWorkers, workerColumns],
  )
  const workerTable = useTableControls(
    searchedWorkers,
    workerColumns,
    {},
    { key: 'name', dir: 'asc' },
  )
  const pagerWorkers = usePagination(workerTable.rows, [queryWorkers, workerTable.filters])

  const logColumns = useMemo(
    () => [
      col<WorkLog>({ key: 'date', label: 'Fecha', filter: 'date', value: (l) => l.date }),
      col<WorkLog>({
        key: 'worker',
        label: 'Trabajador',
        filter: 'list',
        value: (l) => name.get(l.worker) ?? '',
      }),
      col<WorkLog>({
        key: 'activity',
        label: 'Actividad',
        filter: 'text',
        value: (l) => l.activity,
      }),
      col<WorkLog>({
        key: 'batch',
        label: 'Lote',
        filter: 'list',
        value: (l) => (l.batch ? (batchLabel.get(l.batch) ?? '') : ''),
      }),
      col<WorkLog>({
        key: 'event',
        label: 'Evento de salud',
        filter: 'list',
        value: (l) => (l.healthEvent ? (eventLabel.get(l.healthEvent) ?? '') : ''),
      }),
      col<WorkLog>({
        key: 'hours',
        label: 'Horas',
        filter: 'number',
        rangeDecimals: 2,
        value: (l) => l.hours,
      }),
      col<WorkLog>({
        key: 'sede',
        label: 'Sede',
        filter: 'list',
        value: (l) => facilityNameOf(l.facility),
      }),
      plainCol<WorkLog>('notas', 'Notas'),
      plainCol<WorkLog>('acciones', 'Acciones', 'right'),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [name, batchLabel, eventLabel, facilities],
  )
  const [queryLogs, setQueryLogs] = useState('')
  const searchedLogs = useMemo(
    () => searchRows(logsApi.workLogs, queryLogs, columnSearchText(logColumns)),
    [logsApi.workLogs, queryLogs, logColumns],
  )
  const logTable = useTableControls(searchedLogs, logColumns, {}, { key: 'date', dir: 'desc' })
  const pagerLogs = usePagination(logTable.rows, [queryLogs, logTable.filters])

  const confirmDelete = async () => {
    if (!deleting) return
    setBusy(true)
    setDeleteError(null)
    try {
      if (deleting.kind === 'worker') await workersApi.remove(deleting.row.id)
      else await logsApi.remove(deleting.row.id)
      setDeleting(null)
      showToast(
        deleting.kind === 'worker'
          ? `Trabajador ${deleting.row.name} eliminado`
          : 'Registro de horas eliminado',
      )
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  if (workersApi.loading || logsApi.loading) {
    return <TableSkeleton rows={5} label="Cargando personal…" />
  }

  return (
    <div className="space-y-6">
      <Notice tone="info" icon={<Icon name="info" size={16} className="shrink-0" />}>
        El <strong>responsable</strong> de un registro es quien hizo o anotó la actividad; el{' '}
        <strong>trabajador</strong> es la persona cuyo trabajo cuesta dinero, tenga o no cuenta en
        TerraCore. Su pago se registra como gasto de personal en la pestaña Gastos; las horas solo
        quedan registradas y no suman otra vez.
      </Notice>

      {(logsApi.workLogs.length > 0 ||
        expenses.some((expense) => PERSONNEL_CATEGORIES.includes(expense.category))) && (
        <PersonnelCharts workers={workers} workLogs={logsApi.workLogs} expenses={expenses} />
      )}

      <ListPanel
        toolbar={
          <ListPanelHeader>
            <ListPanelTitle title="Trabajadores" subtitle={`${workers.length} trabajador(es)`} />
            <div className="flex flex-wrap items-center gap-2">
              {workers.length > 0 && (
                <SearchField
                  variant="toolbar"
                  placeholder="Buscar trabajadores…"
                  aria-label="Buscar trabajadores"
                  value={queryWorkers}
                  onChange={(e) => setQueryWorkers(e.target.value)}
                />
              )}
              {(queryWorkers || workerTable.isDirty) && (
                <ClearFiltersButton
                  onClick={() => {
                    setQueryWorkers('')
                    workerTable.reset()
                  }}
                />
              )}
            </div>
          </ListPanelHeader>
        }
        footer={workerTable.rows.length > 0 && <Pagination {...pagerWorkers.props} />}
      >
        {workers.length === 0 ? (
          <EmptyState
            icon="hard-hat"
            title="Sin trabajadores registrados"
            description="Agrega tu primer trabajador para comenzar."
          />
        ) : (
          <>
            <DataTable>
              <DataHead>
                <ColumnHeads columns={workerColumns} controls={workerTable} />
              </DataHead>
              <tbody>
                {workerTable.rows.length === 0 && <NoResultsRow span={workerColumns.length} />}
                {pagerWorkers.rows.map((w) => (
                  <DataRow key={w.id} lock={lockOf(w.facility)}>
                    <td className={cn(tdCls, 'font-medium')}>
                      {w.name}
                      <DirtyIndicator isDirty={w.pending} />
                    </td>
                    <td className={tdCls}>{w.document || '-'}</td>
                    <td className={tdCls}>{w.phone || '-'}</td>
                    <td className={tdCls}>{WORKER_PAY_TYPE_LABEL[w.payType]}</td>
                    <td className={cn(tdCls, 'text-right tabular-nums')}>
                      {w.rate == null ? '-' : fmtMoney(w.rate)}
                    </td>
                    <td className={tdCls}>
                      {w.user ? (userName.get(w.user) ?? 'Con cuenta') : 'Sin cuenta'}
                    </td>
                    <td className={cn(tdCls, 'text-right tabular-nums')}>
                      {fmtNumber(hoursOf.get(w.id) ?? 0)}
                    </td>
                    <td className={cn(tdCls, 'text-right tabular-nums')}>
                      {fmtMoney(paidTo.get(w.id) ?? 0)}
                    </td>
                    <td className={tdCls}>{w.isActive ? 'Activo' : 'Inactivo'}</td>
                    <td className={tdCls}>{facilityNameOf(w.facility) || '-'}</td>
                    <td className={cn(tdCls, 'max-w-[16rem] break-words')}>{w.notes || '-'}</td>
                    <td className={tdCls}>
                      <RowActions
                        onEdit={
                          canWrite && !blocks(lockOf(w.facility), 'edit')
                            ? () => {
                                const { id, pending: _p, ...draft } = w
                                setWorkerForm({ id, draft })
                              }
                            : undefined
                        }
                        onDelete={
                          canDelete && !blocks(lockOf(w.facility), 'delete')
                            ? () => setDeleting({ kind: 'worker', row: w })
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

      <ListPanel
        toolbar={
          <ListPanelHeader>
            <ListPanelTitle
              title="Horas trabajadas"
              subtitle="Quién trabajó, en qué y cuánto tiempo"
            />
            <div className="flex flex-wrap items-center gap-2">
              {logsApi.workLogs.length > 0 && (
                <SearchField
                  variant="toolbar"
                  placeholder="Buscar horas…"
                  aria-label="Buscar horas"
                  value={queryLogs}
                  onChange={(e) => setQueryLogs(e.target.value)}
                />
              )}
              {(queryLogs || logTable.isDirty) && (
                <ClearFiltersButton
                  onClick={() => {
                    setQueryLogs('')
                    logTable.reset()
                  }}
                />
              )}
              {canWrite && workers.length > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  iconLeft={<Icon name="clock" size={14} />}
                  onClick={() => setLogForm({ draft: emptyLog(facilityId) })}
                >
                  Registrar horas
                </Button>
              )}
            </div>
          </ListPanelHeader>
        }
        footer={logTable.rows.length > 0 && <Pagination {...pagerLogs.props} />}
      >
        {logsApi.workLogs.length === 0 ? (
          <EmptyState
            icon="clock"
            title="Sin horas registradas"
            description="Agrega tus primeras horas trabajadas para comenzar."
          />
        ) : (
          <>
            <DataTable>
              <DataHead>
                <ColumnHeads columns={logColumns} controls={logTable} />
              </DataHead>
              <tbody>
                {logTable.rows.length === 0 && <NoResultsRow span={logColumns.length} />}
                {pagerLogs.rows.map((l) => (
                  <DataRow key={l.id} lock={lockOf(l.facility)}>
                    <td className={tdCls}>{fmtDate(l.date)}</td>
                    <td className={tdCls}>{name.get(l.worker) ?? '-'}</td>
                    <td className={cn(tdCls, 'font-medium')}>
                      {l.activity}
                      <DirtyIndicator isDirty={l.pending} />
                    </td>
                    <td className={cn(tdCls, 'font-mono text-xs')}>
                      {(l.batch && batchLabel.get(l.batch)) || '-'}
                    </td>
                    <td className={cn(tdCls, 'max-w-[16rem] break-words')}>
                      {(l.healthEvent && eventLabel.get(l.healthEvent)) || '-'}
                    </td>
                    <td className={cn(tdCls, 'text-right tabular-nums')}>{fmtNumber(l.hours)}</td>
                    <td className={tdCls}>{facilityNameOf(l.facility) || '-'}</td>
                    <td className={cn(tdCls, 'max-w-[16rem] break-words')}>{l.notes || '-'}</td>
                    <td className={tdCls}>
                      <RowActions
                        onEdit={
                          canWrite && !blocks(lockOf(l.facility), 'edit')
                            ? () => {
                                const { id, pending: _p, ...draft } = l
                                setLogForm({ id, draft })
                              }
                            : undefined
                        }
                        onDelete={
                          canDelete && !blocks(lockOf(l.facility), 'delete')
                            ? () => setDeleting({ kind: 'log', row: l })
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

      {(workerForm || creating) && (
        <WorkerForm
          initial={workerForm?.draft ?? emptyWorker(facilityId)}
          title={workerForm?.id ? 'Editar trabajador' : 'Nuevo trabajador'}
          isNew={!workerForm?.id}
          onClose={() => {
            setWorkerForm(null)
            onCreatingChange(false)
          }}
          onSave={async (d) => {
            if (workerForm?.id) await workersApi.update(workerForm.id, d)
            else await workersApi.create(d)
            showToast(`Trabajador ${d.name} ${workerForm?.id ? 'actualizado' : 'agregado'}`)
          }}
        />
      )}
      {logForm && (
        <WorkLogForm
          initial={logForm.draft}
          title={logForm.id ? 'Editar horas' : 'Registrar horas'}
          isNew={!logForm.id}
          workers={workers}
          onClose={() => setLogForm(null)}
          onSave={async (d) => {
            if (logForm.id) await logsApi.update(logForm.id, d)
            else await logsApi.create(d)
            showToast(logForm.id ? 'Registro de horas actualizado' : 'Horas registradas')
          }}
        />
      )}
      {deleting && (
        <DeleteConfirmModal
          title={deleting.kind === 'worker' ? 'Eliminar trabajador' : 'Eliminar horas'}
          question={
            deleting.kind === 'worker' ? (
              <>
                ¿Seguro que quieres eliminar a <strong>{deleting.row.name}</strong>?
              </>
            ) : (
              <>
                ¿Seguro que quieres eliminar las <strong>{fmtNumber(deleting.row.hours)} h</strong>{' '}
                de <strong>{deleting.row.activity}</strong>?
              </>
            )
          }
          guidance={
            deleting.kind === 'worker'
              ? 'Sus gastos y sus horas registradas se conservan.'
              : 'Úsalo solo si las registraste por error.'
          }
          error={deleteError}
          busy={busy}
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
