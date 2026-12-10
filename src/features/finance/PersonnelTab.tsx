import { SearchField } from '@/components/molecules/search-field'
import { ClearFiltersButton } from '@/components/molecules/module-actions'
import { ListPanel, ListPanelHeader, ListPanelTitle } from '@/components/shared/ListPanel'
import { Pagination } from '@/components/shared/Pagination'
import { usePagination } from '@/hooks/usePagination'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { EmptyState } from '@/components/molecules/empty-state'
import { KpiCard, KpiDistribution, KpiEmpty } from '@/components/molecules/kpi-card'
import { ChartTooltip } from '@/components/molecules/chart-tooltip'
import { SummaryCards } from '@/components/molecules/summary-cards'
import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import {
  ColumnHeads,
  DataHead,
  DataRow,
  DataTable,
  CreatedAtCell,
  DateCell,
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
import { Notice } from '@/components/molecules/notice'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { UserPhoto } from '@/components/ui/user-photo'
import { Icon } from '@/components/ui/icon'
import { NumberValueInput } from '@/components/ui/number-input'
import { Input } from '@/components/ui/input'
import { TableSkeleton } from '@/components/ui/skeleton'
import { useActiveFacility } from '@/context/facility-context'
import { db } from '@/lib/db'
import { useFacilityLock } from '@/hooks/useFacilityLock'
import { useExpenses, useWorkLogs, useWorkers } from '@/hooks/useMoneyRecords'
import { useRole } from '@/hooks/useRole'
import { useUsuarios } from '@/hooks/useUsuarios'
import type { Usuario } from '@/features/usuarios/types'
import { useExpenseLinks } from '@/features/finance/useRecordLinks'
import { blocks } from '@/lib/facilityLock'
import { writableFacilities } from '@/lib/facilityGuard'
import { FinancePeriodBar } from '@/features/finance/FinancePeriodBar'
import { CalcExplainer } from '@/features/finance/CalcExplainer'
import { explain } from '@/features/finance/calculationGuide'
import { useFinancePeriod } from '@/features/finance/useFinancePeriod'
import { filterByDateRange } from '@/features/finance/summaryPeriod'
import { cn } from '@/lib/utils'
import { FacilityField } from '@/features/finance/FacilityField'
import { fmtDate, fmtMoney, fmtNumber, todayISO } from '@/features/finance/format'
import {
  PERSONNEL_CATEGORIES,
  WORKER_PAY_TYPE_LABEL,
  type WorkLog,
  type WorkLogDraft,
  type Worker,
  type WorkerDraft,
  type WorkerPayType,
} from '@/features/finance/moneyTypes'
import { Field, ModalShell, RowActions, inputCls, tdCls } from '@/features/finance/ui'
import { CustomSelect } from '@/components/shared/form-fields'
import { useToast } from '@/hooks/useToast'
import type { TabCreateProps } from '@/features/finance/tabs'
import { PersonnelCharts } from '@/features/finance/PersonnelCharts'
import {
  mergeWorkEntries,
  useModuleWorkHours,
  validateWorkerEligibility,
  type ModuleWorkEntry,
} from '@/features/finance/personnelHours'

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
function useUserOptions(usuarios: Usuario[]) {
  return useMemo(
    () => usuarios.map((u) => ({ value: u._uuid, label: u.nombre || u.correo || u.id })),
    [usuarios],
  )
}

function WorkerForm({
  initial,
  usuarios,
  title,
  isNew = false,
  createdAt,
  onClose,
  onSave,
}: {
  initial: WorkerDraft
  usuarios: Usuario[]
  title: string
  isNew?: boolean
  createdAt?: string
  onClose: () => void
  onSave: (d: WorkerDraft) => Promise<void>
}) {
  const [draft, setDraft] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const users = useUserOptions(usuarios)
  const set = <K extends keyof WorkerDraft>(key: K, value: WorkerDraft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }))

  const submit = async () => {
    if (!draft.user) return setError('Debes seleccionar un usuario registrado en Usuarios.')
    const linkedUser = usuarios.find((u) => u._uuid === draft.user)
    if (!linkedUser) return setError('Debes seleccionar un usuario registrado en Usuarios.')
    if (!linkedUser.documento.trim())
      return setError('El usuario seleccionado no tiene documento registrado.')
    if (!linkedUser.telefono.trim())
      return setError('El usuario seleccionado no tiene teléfono registrado.')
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
        <Field id="worker-user" label="Usuario en TerraCore" required>
          <CustomSelect
            id="worker-user"
            value={draft.user ?? ''}
            onChange={(v) => {
              const selected = usuarios.find((u) => u._uuid === v)
              setDraft((d) => ({
                ...d,
                user: v || null,
                name: selected?.nombre || selected?.correo || selected?.id || '',
                document: selected?.documento ?? '',
                phone: selected?.telefono ?? '',
                isActive: selected?.activo ?? false,
              }))
            }}
            placeholder="Seleccionar usuario"
            options={users}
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
        <Field id="worker-document" label="Documento" required>
          <Input
            id="worker-document"
            className={inputCls}
            value={draft.document}
            disabled
            disabledTip="El documento se toma del usuario seleccionado en TerraCore."
          />
        </Field>
        <Field id="worker-phone" label="Teléfono" required>
          <Input
            id="worker-phone"
            className={inputCls}
            value={draft.phone}
            disabled
            disabledTip="El teléfono se toma del usuario seleccionado en TerraCore."
          />
        </Field>
        <Field id="worker-active" label="Estado" required>
          <Input
            id="worker-active"
            value={draft.isActive ? 'Activo' : 'Inactivo'}
            disabled
            disabledTip="El estado se toma del usuario seleccionado en TerraCore."
          />
        </Field>
        <FacilityField
          id="worker-facility"
          value={draft.facility}
          initial={initial.facility}
          isNew={isNew}
          onChange={(v) => set('facility', v)}
        />
        <Field id="worker-created-at" label="Fecha de creación">
          <CreatedAtValue id="worker-created-at" createdAt={createdAt} className={inputCls} />
        </Field>
        <Field id="worker-notes" label="Notas" optional>
          <NotesInput
            id="worker-notes"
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

function WorkLogForm({
  initial,
  title,
  isNew = false,
  createdAt,
  workers,
  usuarios,
  workEntries,
  onClose,
  onSave,
}: {
  initial: WorkLogDraft
  title: string
  isNew?: boolean
  createdAt?: string
  workers: Worker[]
  usuarios: Usuario[]
  workEntries: ModuleWorkEntry[]
  onClose: () => void
  onSave: (d: WorkLogDraft) => Promise<void>
}) {
  const [draft, setDraft] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof WorkLogDraft>(key: K, value: WorkLogDraft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }))
  const eligibleWorkers = useMemo(() => workers.filter((w) => Boolean(w.user)), [workers])

  const submit = async () => {
    if (!draft.worker) return setError('Elige el trabajador.')
    const check = validateWorkerEligibility(
      draft.worker,
      workers,
      usuarios,
      workEntries,
      draft.facility,
    )
    if (!check.ok) return setError(check.reason)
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
              ...eligibleWorkers.map((w) => ({ value: w.id, label: w.name })),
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
        <Field id="log-created-at" label="Fecha de creación">
          <CreatedAtValue id="log-created-at" createdAt={createdAt} className={inputCls} />
        </Field>
        <Field id="log-notes" label="Notas" optional>
          <NotesInput
            id="log-notes"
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

const DISMISSED_WORKERS_KEY = 'tc_dismissed_worker_users'

function readDismissedWorkerUsers(): Set<string> {
  try {
    const raw = localStorage.getItem(DISMISSED_WORKERS_KEY)
    return new Set(raw ? (JSON.parse(raw) as string[]) : [])
  } catch {
    return new Set()
  }
}

function addDismissedWorkerUser(userId: string) {
  try {
    const next = readDismissedWorkerUsers()
    next.add(userId)
    localStorage.setItem(DISMISSED_WORKERS_KEY, JSON.stringify([...next]))
  } catch {
    // ignore storage errors
  }
}

function removeDismissedWorkerUser(userId: string) {
  try {
    const next = readDismissedWorkerUsers()
    if (next.delete(userId)) {
      localStorage.setItem(DISMISSED_WORKERS_KEY, JSON.stringify([...next]))
    }
  } catch {
    // ignore storage errors
  }
}

export function PersonnelTab({ creating, onCreatingChange }: TabCreateProps) {
  const workersApi = useWorkers()
  const logsApi = useWorkLogs()
  const { expenses } = useExpenses()
  const showToast = useToast()
  const { isAdmin, currentUserId, canWrite, canDelete } = useRole()
  const { facilityId, facilities } = useActiveFacility()
  const facilityNameOf = (id?: string | null) =>
    (id && facilities.find((f) => f.id === id)?.name) || ''
  const { usuarios, loading: usuariosLoading } = useUsuarios()
  const userOptions = useMemo(
    () => usuarios.map((u) => ({ value: u._uuid, label: u.nombre || u.correo || u.id })),
    [usuarios],
  )
  const userName = useMemo(() => new Map(userOptions.map((u) => [u.value, u.label])), [userOptions])
  const userByUuid = useMemo(() => new Map(usuarios.map((u) => [u._uuid, u])), [usuarios])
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
  const allWorkers = useLiveQuery(() => db.workers.filter((r) => !r.deleted_at).toArray(), [])
  const syncedUsersRef = useRef<Set<string>>(new Set())

  // Registered system users appear as workers by default unless explicitly dismissed.
  useEffect(() => {
    if (workersApi.loading || usuariosLoading || allWorkers === undefined || !canWrite) return
    const writable = writableFacilities(facilities)
    const targetFacility = facilityId ?? (writable.length === 1 ? writable[0].id : null)
    if (!targetFacility) return
    const dismissed = readDismissedWorkerUsers()
    const linkedUsers = new Set([
      ...(workers.map((w) => w.user).filter(Boolean) as string[]),
      ...(allWorkers.map((w) => (w.user ? String(w.user) : '')).filter(Boolean) as string[]),
    ])
    for (const u of usuarios) {
      if (!u.activo) continue
      if (
        linkedUsers.has(u._uuid) ||
        dismissed.has(u._uuid) ||
        syncedUsersRef.current.has(u._uuid)
      ) {
        continue
      }
      syncedUsersRef.current.add(u._uuid)
      void workersApi
        .create({
          facility: targetFacility,
          name: u.nombre || u.correo || u.id,
          document: u.documento || '',
          phone: u.telefono || '',
          user: u._uuid,
          payType: 'salario',
          rate: null,
          isActive: true,
          notes: u.position ? `Cargo: ${u.position}` : '',
        })
        .catch(() => {
          syncedUsersRef.current.delete(u._uuid)
        })
    }
  }, [workersApi, usuarios, usuariosLoading, workers, allWorkers, canWrite, facilityId, facilities])

  const myWorker = useMemo(
    () => (currentUserId ? (workers.find((w) => w.user === currentUserId) ?? null) : null),
    [workers, currentUserId],
  )
  const periodFilter = useFinancePeriod('month')
  const filteredExpenses = useMemo(
    () => filterByDateRange(expenses, (e) => e.date, periodFilter.range),
    [expenses, periodFilter.range],
  )
  const moduleWorkEntries = useModuleWorkHours()
  const allWorkEntries = useMemo(
    () => mergeWorkEntries(moduleWorkEntries, logsApi.workLogs, workers),
    [moduleWorkEntries, logsApi.workLogs, workers],
  )
  const filteredWorkLogs = useMemo(
    () => filterByDateRange(allWorkEntries, (l) => l.date, periodFilter.range),
    [allWorkEntries, periodFilter.range],
  )
  const name = useMemo(() => new Map(workers.map((w) => [w.id, w.name])), [workers])
  const paidTo = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of filteredExpenses) {
      if (e.worker && PERSONNEL_CATEGORIES.includes(e.category)) {
        m.set(e.worker, (m.get(e.worker) ?? 0) + e.amount)
      }
    }
    return m
  }, [filteredExpenses])
  const hoursOf = useMemo(() => {
    const m = new Map<string, number>()
    for (const l of filteredWorkLogs) {
      const key = l.workerId ?? l.userId
      if (key) m.set(key, (m.get(key) ?? 0) + l.hours)
    }
    return m
  }, [filteredWorkLogs])
  const activeWorkers = workers.filter((w) => w.isActive).length
  const inactiveWorkers = workers.length - activeWorkers
  const totalHours = filteredWorkLogs.reduce((sum, l) => sum + l.hours, 0)
  const hoursByWorker = useMemo(
    () =>
      [...hoursOf.entries()]
        .filter(([, h]) => h > 0)
        .sort(([, a], [, b]) => b - a)
        .map(([id, h]) => [name.get(id) ?? userName.get(id) ?? 'Sin trabajador', h] as const),
    [hoursOf, name, userName],
  )
  const personnelExpenses = useMemo(
    () => filteredExpenses.filter((e) => PERSONNEL_CATEGORIES.includes(e.category)),
    [filteredExpenses],
  )
  const totalPayroll = personnelExpenses.reduce((sum, e) => sum + e.amount, 0)
  const payrollByWorker = useMemo(() => {
    const totals = new Map<string, number>()
    for (const e of personnelExpenses) {
      const label = e.worker ? (name.get(e.worker) ?? 'Sin trabajador') : 'Sin trabajador'
      totals.set(label, (totals.get(label) ?? 0) + e.amount)
    }
    return [...totals.entries()].filter(([, amount]) => amount > 0).sort(([, a], [, b]) => b - a)
  }, [personnelExpenses, name])

  const workerColumns = useMemo(
    () => [
      col<Worker>({
        key: 'name',
        label: 'Nombre del trabajador',
        filter: 'list',
        value: (w) => w.name,
      }),
      col<Worker>({
        key: 'document',
        label: 'Documento de identidad',
        filter: 'list',
        value: (w) => w.document,
      }),
      col<Worker>({ key: 'phone', label: 'Teléfono', filter: 'list', value: (w) => w.phone }),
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
        label: 'Horas trabajadas',
        filter: 'number',
        format: 'hours',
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
        label: 'Estado del trabajador',
        filter: 'list',
        value: (w) => (w.isActive ? 'Activo' : 'Inactivo'),
      }),
      col<Worker>({
        key: 'sede',
        label: 'Sede',
        filter: 'list',
        value: (w) => facilityNameOf(w.facility),
      }),
      col<Worker>({
        key: 'createdAt',
        label: 'Fecha de creación',
        filter: 'date',
        value: (w) => w.createdAt ?? '',
      }),
      notesCol<Worker>('notas', (r) => r.notes, 'Notas del trabajador'),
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

  const workerLabelOf = (l: ModuleWorkEntry) =>
    (l.workerId ? name.get(l.workerId) : undefined) ?? userName.get(l.userId) ?? ''

  const logColumns = useMemo(
    () => [
      col<ModuleWorkEntry>({
        key: 'date',
        label: 'Fecha del trabajo',
        filter: 'date',
        value: (l) => l.date,
      }),
      col<ModuleWorkEntry>({
        key: 'worker',
        label: 'Trabajador',
        filter: 'list',
        value: workerLabelOf,
      }),
      col<ModuleWorkEntry>({
        key: 'activity',
        label: 'Actividad',
        filter: 'list',
        value: (l) => l.activity,
      }),
      col<ModuleWorkEntry>({
        key: 'batch',
        label: 'Lote',
        filter: 'list',
        value: (l) => (l.batch ? (batchLabel.get(l.batch) ?? '') : ''),
      }),
      col<ModuleWorkEntry>({
        key: 'event',
        label: 'Evento de salud',
        filter: 'list',
        value: (l) => (l.healthEvent ? (eventLabel.get(l.healthEvent) ?? '') : ''),
      }),
      col<ModuleWorkEntry>({
        key: 'hours',
        label: 'Horas trabajadas',
        filter: 'number',
        format: 'hours',
        rangeDecimals: 2,
        value: (l) => l.hours,
      }),
      col<ModuleWorkEntry>({
        key: 'sede',
        label: 'Sede',
        filter: 'list',
        value: (l) => facilityNameOf(l.facility),
      }),
      col<ModuleWorkEntry>({
        key: 'createdAt',
        label: 'Fecha de creación',
        filter: 'date',
        value: (l) => l.createdAt,
      }),
      notesCol<ModuleWorkEntry>('notas', (r) => r.notes, 'Notas del registro'),
      plainCol<ModuleWorkEntry>('acciones', 'Acciones', 'right'),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [name, userName, batchLabel, eventLabel, facilities],
  )
  const [queryLogs, setQueryLogs] = useState('')
  const searchedLogs = useMemo(
    () => searchRows(filteredWorkLogs, queryLogs, columnSearchText(logColumns)),
    [filteredWorkLogs, queryLogs, logColumns],
  )
  const logTable = useTableControls(searchedLogs, logColumns, {}, { key: 'date', dir: 'desc' })
  const pagerLogs = usePagination(logTable.rows, [queryLogs, logTable.filters, periodFilter.range])

  const confirmDelete = async () => {
    if (!deleting) return
    setBusy(true)
    setDeleteError(null)
    try {
      if (deleting.kind === 'worker') {
        if (deleting.row.user) addDismissedWorkerUser(deleting.row.user)
        await workersApi.remove(deleting.row.id)
      } else await logsApi.remove(deleting.row.id)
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

  const { suffix, inPeriod } = periodFilter

  return (
    <div className="space-y-6">
      <FinancePeriodBar ariaLabel="Período de personal" {...periodFilter.barProps} />

      <SummaryCards columns={3}>
        {(openCards) => (
          <>
            <KpiCard
              label="Personal activo"
              value={activeWorkers}
              sub={
                workers.length
                  ? `${workers.length} trabajador(es) registrado(s)`
                  : 'Sin trabajadores registrados'
              }
              icon={<Icon name="hard-hat" size={20} />}
              status={{ kind: 'good', count: activeWorkers }}
            >
              <KpiDistribution
                open={openCards}
                label="Estado del equipo"
                empty={<KpiEmpty>Ningún trabajador registrado en Personal</KpiEmpty>}
                items={[
                  {
                    key: 'active',
                    label: 'Activos',
                    count: activeWorkers,
                    value: activeWorkers,
                    icon: <Icon name="circle-check" size={15} />,
                    chipClass: 'bg-success-100 text-success-foreground',
                    barClass: 'bg-success',
                    tooltip: (
                      <ChartTooltip
                        title="Personal activo"
                        rows={workers
                          .filter((worker) => worker.isActive)
                          .slice(0, 6)
                          .map((worker) => ({
                            label: worker.name,
                            value:
                              worker.payType === 'jornal'
                                ? 'Jornal'
                                : worker.payType === 'contratista'
                                  ? 'Contratista'
                                  : 'Salario',
                          }))}
                      />
                    ),
                  },
                  {
                    key: 'inactive',
                    label: 'Inactivos',
                    count: inactiveWorkers,
                    value: inactiveWorkers,
                    icon: <Icon name="user" size={15} />,
                    barClass: 'bg-destructive',
                    tooltip: (
                      <ChartTooltip
                        title="Personal inactivo"
                        rows={workers
                          .filter((worker) => !worker.isActive)
                          .slice(0, 6)
                          .map((worker) => ({
                            label: worker.name,
                            value:
                              worker.payType === 'jornal'
                                ? 'Jornal'
                                : worker.payType === 'contratista'
                                  ? 'Contratista'
                                  : 'Salario',
                          }))}
                      />
                    ),
                  },
                ]}
              />
              <CalcExplainer items={[explain('personal-activos', 'semilla')]} />
            </KpiCard>
            <KpiCard
              label={`Horas registradas ${suffix}`}
              value={fmtNumber(totalHours)}
              sub={
                filteredWorkLogs.length
                  ? `${filteredWorkLogs.length} registro(s) ${inPeriod}`
                  : `Sin horas ${inPeriod}`
              }
              icon={<Icon name="clock" size={20} />}
              status={{ kind: 'info', count: totalHours }}
            >
              <KpiDistribution
                open={openCards}
                label="Por trabajador"
                max={4}
                empty={<KpiEmpty>Ningún registro de horas de Personal {inPeriod}</KpiEmpty>}
                items={hoursByWorker.map(([worker, hours]) => ({
                  key: worker,
                  label: worker,
                  count: `${fmtNumber(hours)} h`,
                  value: hours,
                  icon: <Icon name="clock" size={15} />,
                  chipClass: 'bg-info-100 text-info-foreground',
                  barClass: 'bg-info',
                  tooltip: (
                    <ChartTooltip
                      title={`Registros de ${worker}`}
                      rows={filteredWorkLogs
                        .filter((log) => {
                          const owner = log.workerId ?? log.userId
                          return (
                            (name.get(owner) ?? userName.get(owner) ?? 'Sin trabajador') === worker
                          )
                        })
                        .slice(0, 6)
                        .map((log) => ({
                          label: log.activity || 'Actividad sin descripción',
                          value: `${fmtDate(log.date)} · ${fmtNumber(log.hours)} h`,
                        }))}
                    />
                  ),
                }))}
              />
              <CalcExplainer items={[explain('personal-horas', 'semilla')]} />
            </KpiCard>
            <KpiCard
              label={`Costo de personal ${suffix}`}
              value={fmtMoney(totalPayroll)}
              sub={
                personnelExpenses.length
                  ? `${personnelExpenses.length} pago(s) ${inPeriod}`
                  : `Sin pagos de personal ${inPeriod}`
              }
              icon={<Icon name="dollar-sign" size={20} />}
              status={{ kind: 'alert', count: totalPayroll }}
            >
              <KpiDistribution
                open={openCards}
                label="Por trabajador"
                max={4}
                empty={<KpiEmpty>Ningún pago de Personal registrado {inPeriod}</KpiEmpty>}
                items={payrollByWorker.map(([worker, amount]) => ({
                  key: worker,
                  label: worker,
                  count: fmtMoney(amount),
                  value: amount,
                  icon: <Icon name="dollar-sign" size={15} />,
                  chipClass: 'bg-destructive-100 text-destructive-900',
                  barClass: 'bg-destructive',
                  tooltip: (
                    <ChartTooltip
                      title={`Pagos a ${worker}`}
                      rows={personnelExpenses
                        .filter(
                          (expense) =>
                            (expense.worker ? name.get(expense.worker) : undefined) === worker,
                        )
                        .slice(0, 6)
                        .map((expense) => ({
                          label: expense.description || 'Pago de personal',
                          value: `${fmtDate(expense.date)} · ${fmtMoney(expense.amount)}`,
                        }))}
                    />
                  ),
                }))}
              />
              <CalcExplainer items={[explain('personal-costo', 'semilla')]} />
            </KpiCard>
          </>
        )}
      </SummaryCards>

      <Notice tone="info" icon={<Icon name="info" size={16} className="shrink-0" />}>
        El <strong>responsable</strong> de un registro es quien hizo o anotó la actividad; el{' '}
        <strong>trabajador</strong> debe ser un usuario registrado en TerraCore que ya haya
        ingresado al sistema y tenga horas registradas en Producción o Salud animal para poder
        asignarle horas o pagos en Gastos. Las horas solo quedan registradas y no suman otra vez.
      </Notice>

      <PersonnelCharts
        workers={workers}
        workLogs={filteredWorkLogs.map((e) => ({
          id: e.id,
          worker: e.workerId ?? e.userId,
          facility: e.facility,
          date: e.date,
          hours: e.hours,
          activity: e.activity,
          batch: e.batch,
          healthEvent: e.healthEvent,
          notes: e.notes,
        }))}
        expenses={filteredExpenses}
        period={periodFilter.period}
        custom={periodFilter.custom}
        range={periodFilter.range}
      />

      <div className="space-y-3">
        <ListPanelTitle
          title={`Horas trabajadas ${suffix}`}
          subtitle={
            filteredWorkLogs.length
              ? `${filteredWorkLogs.length} registro(s) ${inPeriod} · ${fmtNumber(totalHours)} h en total`
              : `Sin horas registradas ${inPeriod}. Quién trabajó, en qué y cuánto tiempo.`
          }
        />
        <ListPanel
          toolbar={
            <ListPanelHeader>
              <SearchField
                variant="toolbar"
                placeholder="Buscar horas…"
                aria-label="Buscar horas"
                value={queryLogs}
                onChange={(e) => setQueryLogs(e.target.value)}
              />
              {(queryLogs || logTable.isDirty || (canWrite && workers.length > 0)) && (
                <div className="flex flex-wrap items-center gap-2">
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
                      variant="primary"
                      iconLeft={<Icon name="clock" size={14} />}
                      onClick={() => setLogForm({ draft: emptyLog(facilityId) })}
                    >
                      Registrar horas
                    </Button>
                  )}
                </div>
              )}
            </ListPanelHeader>
          }
          footer={logTable.rows.length > 0 && <Pagination {...pagerLogs.props} />}
        >
          {filteredWorkLogs.length === 0 ? (
            <EmptyState
              icon="clock"
              title={`Sin horas ${inPeriod}`}
              description={
                allWorkEntries.length === 0
                  ? 'Agrega tus primeras horas trabajadas para comenzar.'
                  : 'No hay horas registradas para el período seleccionado.'
              }
            />
          ) : (
            <>
              <DataTable isEmpty={logTable.rows.length === 0}>
                <DataHead>
                  <ColumnHeads columns={logColumns} controls={logTable} />
                </DataHead>
                <tbody>
                  {pagerLogs.rows.map((l) => {
                    const manualLog =
                      l.source === 'personal' ? logsApi.workLogs.find((w) => w.id === l.id) : null
                    return (
                      <DataRow key={l.id} lock={lockOf(l.facility)}>
                        <DateCell value={fmtDate(l.date)} className="text-foreground" />
                        <td className={tdCls}>{workerLabelOf(l) || '-'}</td>
                        <td className={cn(tdCls, 'font-medium')}>
                          {l.activity}
                          <DirtyIndicator isDirty={manualLog?.pending} />
                        </td>
                        <td className={cn(tdCls, 'font-mono text-xs text-muted-foreground')}>
                          {(l.batch && batchLabel.get(l.batch)) || '-'}
                        </td>
                        <td className={cn(tdCls, 'max-w-[16rem] break-words')}>
                          {(l.healthEvent && eventLabel.get(l.healthEvent)) || '-'}
                        </td>
                        <QtyCell value={fmtNumber(l.hours)} className="font-normal" />
                        <td className={tdCls}>{facilityNameOf(l.facility) || '-'}</td>
                        <CreatedAtCell value={l.createdAt} />
                        <NoteCell note={l.notes || null} maxWidthClass="max-w-[16rem]" />
                        <td className={tdCls}>
                          {manualLog ? (
                            <RowActions
                              onEdit={
                                canWrite && !blocks(lockOf(l.facility), 'edit')
                                  ? () => {
                                      const { id, pending: _p, ...draft } = manualLog
                                      setLogForm({ id, draft })
                                    }
                                  : undefined
                              }
                              onDelete={
                                canDelete && !blocks(lockOf(l.facility), 'delete')
                                  ? () => setDeleting({ kind: 'log', row: manualLog })
                                  : undefined
                              }
                            />
                          ) : (
                            '-'
                          )}
                        </td>
                      </DataRow>
                    )
                  })}
                </tbody>
              </DataTable>
            </>
          )}
        </ListPanel>
      </div>

      <div className="border-t border-border pt-6 space-y-5">
        <ListPanelTitle
          title="Trabajadores"
          subtitle={`${workers.length} trabajador(es) · Este listado no se ve afectado por los filtros de tiempo.`}
        />
        <ListPanel
          toolbar={
            <ListPanelHeader>
              <SearchField
                variant="toolbar"
                placeholder="Buscar trabajadores…"
                aria-label="Buscar trabajadores"
                value={queryWorkers}
                onChange={(e) => setQueryWorkers(e.target.value)}
              />
              {(queryWorkers ||
                workerTable.isDirty ||
                (isAdmin && myWorker && !blocks(lockOf(myWorker.facility), 'delete'))) && (
                <div className="flex flex-wrap items-center gap-2">
                  {(queryWorkers || workerTable.isDirty) && (
                    <ClearFiltersButton
                      onClick={() => {
                        setQueryWorkers('')
                        workerTable.reset()
                      }}
                    />
                  )}
                  {isAdmin && myWorker && !blocks(lockOf(myWorker.facility), 'delete') && (
                    <Button
                      size="sm"
                      variant="danger"
                      iconLeft={<Icon name="user-minus" size={14} />}
                      onClick={() => setDeleting({ kind: 'worker', row: myWorker })}
                    >
                      Quitarme de trabajadores
                    </Button>
                  )}
                </div>
              )}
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
          ) : workerTable.rows.length === 0 ? (
            <EmptyState
              icon="search"
              title="Sin coincidencias"
              description="Ningún trabajador coincide con tu búsqueda."
            />
          ) : (
            <ul className="m-0 grid list-none grid-cols-1 gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
              {pagerWorkers.rows.map((w) => {
                const linkedUser = w.user ? userByUuid.get(w.user) : undefined
                const isAdminUser = linkedUser?.rol === 'Administrador'
                return (
                  <li
                    key={w.id}
                    className={cn(
                      'flex flex-col rounded-xl border bg-white p-6 transition-shadow duration-[120ms] hover:shadow-md',
                      isAdminUser
                        ? 'border-primary-100 bg-primary-50 ring-1 ring-primary-100'
                        : 'border-border',
                      !w.isActive && 'opacity-60',
                    )}
                  >
                    <div className="flex items-start gap-4">
                      <UserPhoto
                        src={linkedUser?.avatar ?? null}
                        name={w.name}
                        size={64}
                        tone={isAdminUser ? 'brand' : 'light'}
                      />
                      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 flex-col">
                            <p className="m-0 flex flex-wrap items-center gap-1.5 text-lg leading-snug font-semibold text-foreground">
                              <span className="break-words">{w.name}</span>
                              <DirtyIndicator isDirty={w.pending} />
                              {w.user && w.user === currentUserId && (
                                <span className="shrink-0 rounded-sm bg-muted px-1.5 py-px text-2xs font-semibold text-muted-foreground">
                                  Tú
                                </span>
                              )}
                            </p>
                            <p
                              className={cn(
                                'm-0 mt-0.5 flex items-start gap-1.5 text-sm font-semibold',
                                linkedUser?.position ? 'text-primary' : 'text-muted-foreground',
                              )}
                            >
                              <Icon name="briefcase" size={14} className="mt-0.5 shrink-0" />
                              <span className="break-words">
                                {linkedUser?.position || WORKER_PAY_TYPE_LABEL[w.payType]}
                              </span>
                            </p>
                          </div>
                          <div className="-mt-1 -mr-1.5 shrink-0">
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
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <Badge tone="neutral" dot={false}>
                            {WORKER_PAY_TYPE_LABEL[w.payType]}
                            {w.rate != null ? ` · ${fmtMoney(w.rate)}` : ''}
                          </Badge>
                          <Badge tone={w.isActive ? 'success' : 'neutral'} dot={false}>
                            {w.isActive ? 'Activo' : 'Inactivo'}
                          </Badge>
                        </div>
                      </div>
                    </div>
                    <dl className="m-0 mt-5 grid gap-3 border-t border-muted pt-4 text-sm">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div className="flex min-w-0 items-start gap-2 text-foreground">
                          <dt className="sr-only">Correo</dt>
                          <Icon
                            name="mail"
                            size={15}
                            className="mt-0.5 shrink-0 text-muted-foreground"
                          />
                          <dd className="m-0 min-w-0 break-all" title={linkedUser?.correo || ''}>
                            {linkedUser?.correo || '-'}
                          </dd>
                        </div>
                        <div className="flex min-w-0 items-start gap-2 text-foreground">
                          <dt className="sr-only">Teléfono</dt>
                          <Icon
                            name="phone"
                            size={15}
                            className="mt-0.5 shrink-0 text-muted-foreground"
                          />
                          <dd className="m-0 min-w-0 break-words tabular-nums">
                            {w.phone || linkedUser?.telefono || '-'}
                          </dd>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-baseline justify-between gap-2 text-muted-foreground">
                        <dt>Pagado</dt>
                        <dd className="m-0 font-semibold text-foreground tabular-nums">
                          {fmtMoney(paidTo.get(w.id) ?? 0)}
                        </dd>
                      </div>
                      <div className="flex flex-wrap items-baseline justify-between gap-2 text-muted-foreground">
                        <dt>Horas</dt>
                        <dd className="m-0 font-medium text-foreground tabular-nums">
                          {fmtNumber(hoursOf.get(w.id) ?? 0)} h
                        </dd>
                      </div>
                      <div className="flex flex-wrap items-baseline justify-between gap-2 text-muted-foreground">
                        <dt>Sede</dt>
                        <dd className="m-0 text-foreground">{facilityNameOf(w.facility) || '-'}</dd>
                      </div>
                      {w.notes && (
                        <div className="flex flex-wrap items-baseline justify-between gap-2 text-muted-foreground">
                          <dt>Notas</dt>
                          <dd className="m-0 text-right text-foreground break-words">{w.notes}</dd>
                        </div>
                      )}
                    </dl>
                  </li>
                )
              })}
            </ul>
          )}
        </ListPanel>
      </div>

      {(workerForm || creating) && (
        <WorkerForm
          initial={workerForm?.draft ?? emptyWorker(facilityId)}
          usuarios={usuarios}
          title={workerForm?.id ? 'Editar trabajador' : 'Nuevo trabajador'}
          isNew={!workerForm?.id}
          createdAt={
            workerForm?.id ? workers.find((w) => w.id === workerForm.id)?.createdAt : undefined
          }
          onClose={() => {
            setWorkerForm(null)
            onCreatingChange(false)
          }}
          onSave={async (d) => {
            if (d.user) removeDismissedWorkerUser(d.user)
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
          createdAt={
            logForm.id
              ? logsApi.workLogs.find((log) => log.id === logForm.id)?.createdAt
              : undefined
          }
          workers={workers}
          usuarios={usuarios}
          workEntries={allWorkEntries}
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
