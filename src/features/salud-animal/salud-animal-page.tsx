import { isMissing } from '@/lib/requiredFields'
import { syncAfterImport } from '@/lib/afterImport'
import {
  QTY_DECIMALS,
  fmtQty,
  parseQuantityText,
  quantityFromClean,
  toQtyString,
} from '@/lib/quantity'
import {
  NEXT_DOSE_LABEL,
  isNextDoseDueWithin,
  isNextDoseExpired,
  localToday,
  nextDoseState,
  type NextDoseState,
} from './doseStatus'
import { colMinWidth } from '@/lib/tableWidths'
import React, { useState, useMemo, useEffect, useRef } from 'react'
import { NumberInput } from '@/components/ui/number-input'
import { createPortal } from 'react-dom'
import { AppLayout } from '@/components/layout/AppLayout'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { Pagination } from '@/components/shared/Pagination'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Badge } from '@/components/ui/badge'
import { IconButton } from '@/components/ui/icon-button'
import { EmptyState } from '@/components/molecules/empty-state'
import { PageHeader } from '@/components/molecules/page-header'
import { Segmented, Segment } from '@/components/molecules/segmented'
import { SearchField } from '@/components/molecules/search-field'
import { cn } from '@/lib/utils'
import type { VacunaRecord, AnimalSimple } from '@/features/salud-animal/types'
import type { Usuario } from '@/features/usuarios/types'
import { useSaludAnimal } from '@/hooks/useSaludAnimal'
import { ScopeBadge } from '@/components/shared/ScopeBadge'
import { useAnimales } from '@/hooks/useAnimales'
import { useInsumos } from '@/hooks/useInsumos'
import { StockReason } from '@/features/insumos/insumosService'
import {
  supplyDecreasedOf,
  vaccineDoseDiscount,
  importVacunas,
  vacunasToCSV,
} from '@/features/salud-animal/saludService'
import type {
  VacunaImportRow,
  ImportResult as VacunaImportResult,
  ImportRowError,
} from '@/features/salud-animal/saludService'
import { parseISO, fmtDateTime } from '@/features/salud-animal/dates'
import type { SupplyDecreased } from '@/features/salud-animal/types'
import type { Insumo } from '@/features/insumos/types'
import { Checkbox } from '@/components/ui/checkbox'
import { useRole } from '@/hooks/useRole'
import { useModuleAccess } from '@/hooks/useModuleAccess'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { EXPORT_ROLE_BLOCKED_MSG } from '@/lib/plan'
import { TrialBlockModal } from '@/components/shared/TrialBlockModal'
import { PastDueModal } from '@/components/shared/PastDueModal'
import { AnimalDetailModal } from '@/components/animals/AnimalDetailModal'
import { CalendarioVacunaciones } from '@/components/SaludAnimal/CalendarioVacunaciones'
import { ExportButton } from '@/components/shared/ExportButton'
import { ImportButton } from '@/components/shared/ImportButton'
import { readImportFile } from '@/lib/importFile'
import { ExportRequestModal } from '@/components/ExportRequestModal'
import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import { TextAction } from '@/components/ui/text-action'
import { logCsvActivity, logCsvImport } from '@/services/csvActivity'
import { checkExportApproval, consumeExportApproval } from '@/services/exportRequest'

// ── Helpers (auth) ────────────────────────────────────────────────────────
function getCurrentUserUuid(): string {
  try {
    const t = localStorage.getItem('tc_access') ?? sessionStorage.getItem('tc_access')
    if (!t) return ''
    return JSON.parse(atob(t.split('.')[1])).user_id ?? ''
  } catch {
    return ''
  }
}

// ── Types ──────────────────────────────────────────────────────────────────
type Resultado = 'exitoso' | 'reacción' | 'pendiente'
type Tab = 'alertas' | 'historial' | 'por-animal'

interface DateRangeFilter {
  from: string
  to: string
}
interface NumRangeFilter {
  min: string
  max: string
}
type ColFilterVal = string | string[] | DateRangeFilter | NumRangeFilter | null
type FilterKind = 'text' | 'daterange' | 'multi' | 'numrange'

type ModalState =
  | { kind: 'new'; animalId?: string }
  | { kind: 'edit'; row: VacunaRecord }
  | { kind: 'delete'; row: VacunaRecord }
  | { kind: 'import' }

// ── Constants ─────────────────────────────────────────────────────────────
const _n = new Date()
const _pad = (n: number) => String(n).padStart(2, '0')
const TODAY_ISO = `${_n.getFullYear()}-${_pad(_n.getMonth() + 1)}-${_pad(_n.getDate())}`
const TODAY = new Date(TODAY_ISO + 'T00:00:00')

const VACUNAS = [
  'Aftosa + Brucella',
  'Antiparasitario',
  'Antiparasitario ivermectina',
  'Antibiótico Penicilina',
  'Triple Bovina',
  'Reproductiva',
  'Oxitetraciclina',
  'Encefalitis equina',
  'Tétanos equino',
  'Vitamina ADE',
  'Parvovirus porcino',
  'Desparasitación porcina',
  'Mixta ovina',
  'Cólera porcina',
]

/** Outcome of the applied dose. A legacy 'pendiente' record keeps showing it, but is not offered. */
const RESULTADOS: Resultado[] = ['exitoso', 'reacción']
const UNIDADES = ['ml', 'cc', 'ui', 'g']

// ── Helpers ───────────────────────────────────────────────────────────────
function fmtDate(iso: string): string {
  if (!iso || iso === '—') return '—'
  const d = parseISO(iso)
  if (!d) return '—'
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
}

function vaccineCreatedMessage(
  animalName: string,
  decreased: SupplyDecreased | null,
  insumos: Insumo[],
): string {
  const base = `Vacunación de ${animalName} registrada`
  if (!decreased) return base
  const unit = insumos.find((i) => i._uuid === decreased.supply_id)?.unidad
  const qty = (n: number) => (unit ? `${n} ${unit}` : String(n))
  return `${base}. Se descontaron ${qty(decreased.quantity_decreased)} de ${decreased.supply_name}; quedan ${qty(decreased.remaining)}.`
}

function fmtShort(iso: string): string {
  const dt = parseISO(iso)
  if (!dt) return '—'
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
  return `${dt.getDate()} ${meses[dt.getMonth()]}`
}

function daysBetween(iso: string): number | null {
  const dt = parseISO(iso)
  if (!dt) return null
  return Math.round((dt.getTime() - TODAY.getTime()) / 86_400_000)
}

type RelDays =
  | { kind: 'overdue'; text: string; days: number }
  | { kind: 'today'; text: string; days: 0 }
  | { kind: 'tomorrow'; text: string; days: 1 }
  | { kind: 'future'; text: string; days: number }

function relDays(iso: string): RelDays | null {
  const d = daysBetween(iso)
  if (d === null) return null
  if (d < 0)
    return {
      kind: 'overdue',
      text: `Venció hace ${-d} día${-d === 1 ? '' : 's'}`,
      days: d,
    }
  if (d === 0) return { kind: 'today', text: 'Hoy', days: 0 }
  if (d === 1) return { kind: 'tomorrow', text: 'Mañana', days: 1 }
  return { kind: 'future', text: `En ${d} días`, days: d }
}

function animalById(id: string, animals: AnimalSimple[]): AnimalSimple {
  return (
    animals.find((a) => a._uuid === id) ?? {
      _uuid: id,
      id: '—',
      nombre: '—',
      especie: '—',
      raza: '—',
      estado: '—',
    }
  )
}

function nextId(records: VacunaRecord[]): string {
  const nums = records.map((r) => parseInt(r.id.replace('VAC-', ''), 10)).filter((n) => !isNaN(n))
  const next = nums.length > 0 ? Math.max(...nums) + 1 : 1
  return `VAC-${String(next).padStart(3, '0')}`
}

const RESULT_LABEL: Record<string, string> = {
  exitoso: 'Exitoso',
  reacción: 'Reacción adversa',
  pendiente: 'Pendiente',
}
const NEXT_DOSE_TONE: Record<NextDoseState, 'success' | 'error' | 'warning' | 'neutral'> = {
  aplicada: 'success',
  vencida: 'error',
  'por-vencer': 'warning',
  pendiente: 'neutral',
  'sin-fecha': 'neutral',
}

/** Two independent statuses: the applied dose (its result) and the next dose. */
function NextDoseBadge({ r }: { r: VacunaRecord }) {
  const state = nextDoseState(r)
  return <Badge tone={NEXT_DOSE_TONE[state]}>{NEXT_DOSE_LABEL[state]}</Badge>
}

// ── KpiStrip ──────────────────────────────────────────────────────────────
function HealthKpi({
  icon,
  value,
  label,
  tone,
}: {
  icon: string
  value: number
  label: string
  tone: 'danger' | 'warning' | 'info' | 'success'
}) {
  const shell = {
    danger: 'bg-destructive-100 border-destructive-300 text-destructive-900',
    warning: 'bg-warning-100 border-warning-300 text-warning-foreground',
    info: 'bg-white border-border text-foreground',
    success: 'bg-white border-border text-foreground',
  }[tone]
  const chip = {
    danger: 'bg-white text-destructive-900',
    warning: 'bg-white text-warning-foreground',
    info: 'bg-info-100 text-info-foreground',
    success: 'bg-success-100 text-success-foreground',
  }[tone]
  const tinted = tone === 'danger' || tone === 'warning'
  return (
    <div
      className={cn(
        'flex items-center gap-3.5 rounded-xl border px-5 py-[18px]',
        'max-md:w-[132px] max-md:shrink-0 max-md:flex-col max-md:items-start max-md:gap-2 max-md:p-3',
        shell,
      )}
    >
      <span
        className={cn(
          'flex size-11 shrink-0 items-center justify-center rounded-[12px]',
          'max-md:size-auto max-md:bg-transparent',
          chip,
        )}
      >
        <Icon name={icon} size={20} />
      </span>
      <span className="flex flex-col gap-0.5">
        <span className="text-[26px] font-bold leading-none tabular-nums max-md:text-[22px]">
          {value}
        </span>
        <span
          className={cn('text-xs', tinted ? 'font-semibold' : 'font-medium text-muted-foreground')}
        >
          {label}
        </span>
      </span>
    </div>
  )
}

function KpiStrip({ historial }: { historial: VacunaRecord[] }) {
  // From the next-dose date and its applied flag only, never from the result of
  // the first dose. A next dose already applied is never overdue or upcoming.
  const today = localToday()
  const expired = historial.filter((r) => isNextDoseExpired(r, today)).length
  const dueSoon = historial.filter((r) => isNextDoseDueWithin(r, 30, today))
  const inFiveDays = historial.filter((r) => isNextDoseDueWithin(r, 5, today)).length
  const monthPrefix = TODAY_ISO.slice(0, 7)
  const appliedThisMonth = historial.filter((r) => r.aplicada.startsWith(monthPrefix)).length
  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:grid md:grid-cols-4 md:gap-4 md:overflow-visible md:px-0">
      <HealthKpi icon="circle-alert" value={expired} label="Vacunas vencidas" tone="danger" />
      <HealthKpi icon="clock" value={inFiveDays} label="Vencen en 5 días" tone="warning" />
      <HealthKpi icon="calendar-days" value={dueSoon.length} label="Próximos 30 días" tone="info" />
      <HealthKpi
        icon="circle-check"
        value={appliedThisMonth}
        label="Aplicadas este mes"
        tone="success"
      />
    </div>
  )
}

// ── AlertasTab ────────────────────────────────────────────────────────────
type AlertRow = VacunaRecord & { rel: RelDays }

function VacunaAlertRow({
  row,
  kind,
  animals,
  onDetail,
  onEdit,
  canWrite,
}: {
  row: AlertRow
  kind: 'overdue' | 'upcoming'
  animals: AnimalSimple[]
  onDetail: (a: AnimalSimple) => void
  onEdit?: (r: VacunaRecord) => void
  canWrite?: boolean
}) {
  const a = animalById(row.animalId, animals)
  const soon = row.rel.kind === 'today' || row.rel.kind === 'tomorrow'
  const tone = kind === 'overdue' ? 'error' : soon ? 'warning' : 'info'
  const chipCls =
    kind === 'overdue'
      ? 'bg-destructive-100 text-destructive-900'
      : soon
        ? 'bg-warning-100 text-warning-foreground'
        : 'bg-info-100 text-info-foreground'
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-muted px-4 py-3.5 last:border-b-0 md:px-5">
      <span
        className={cn('flex size-10 shrink-0 items-center justify-center rounded-[11px]', chipCls)}
      >
        <Icon name="syringe" size={18} />
      </span>
      <span className="flex min-w-0 flex-1 basis-40 flex-col gap-0.5">
        <span className="text-md font-semibold text-foreground">{row.vacuna}</span>
        <span className="text-xs text-muted-foreground">
          {a.nombre} · <span className="font-mono">{a.id}</span> · Fecha de refuerzo{' '}
          {fmtShort(row.proxima)}
        </span>
      </span>
      <Badge tone={tone} dot={false}>
        {row.rel.text}
      </Badge>
      <div className="flex gap-2 max-md:w-full">
        <Button
          variant="secondary"
          size="sm"
          iconLeft={<Icon name="eye" size={14} />}
          className="max-md:min-h-12 max-md:flex-1"
          onClick={() => onDetail(a)}
        >
          Ver animal
        </Button>
        {kind === 'overdue' && canWrite && onEdit && (
          <Button
            variant="primary"
            size="sm"
            iconLeft={<Icon name="check" size={14} />}
            className="max-md:min-h-12 max-md:flex-1"
            onClick={() => onEdit(row)}
          >
            Marcar como aplicada
          </Button>
        )}
      </div>
    </div>
  )
}

function AlertasTab({
  historial,
  animals,
  onDetail,
  onNew: _onNew,
  onEdit,
  canWrite,
  syncKey: _syncKey,
}: {
  historial: VacunaRecord[]
  animals: AnimalSimple[]
  onDetail: (a: AnimalSimple) => void
  onNew?: (animalId?: string) => void
  onEdit?: (r: VacunaRecord) => void
  canWrite?: boolean
  syncKey?: number
}) {
  const overdue: AlertRow[] = []
  const upcoming: AlertRow[] = []
  historial.forEach((r) => {
    if (isNextDoseExpired(r)) {
      const rel = relDays(r.proxima) ?? { kind: 'overdue' as const, text: 'Vencida', days: -1 }
      overdue.push({ ...r, rel })
    } else if (isNextDoseDueWithin(r, 30)) {
      const rel = relDays(r.proxima) ?? {
        kind: 'future' as const,
        text: fmtDate(r.proxima),
        days: 999,
      }
      upcoming.push({ ...r, rel })
    }
  })
  overdue.sort((a, b) => a.rel.days - b.rel.days)
  upcoming.sort((a, b) => a.rel.days - b.rel.days)

  const calendario = (
    <CalendarioVacunaciones
      animals={animals}
      onAnimalDetail={onDetail}
      vaccineRecords={historial}
    />
  )

  if (overdue.length === 0 && upcoming.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <div className="rounded-xl border border-border bg-white">
          <EmptyState icon={<Icon name="circle-check" size={36} className="text-success" />}>
            <p className="text-base font-semibold text-foreground">Sin alertas activas</p>
            <p>No hay vacunas vencidas ni próximas en los próximos 30 días.</p>
          </EmptyState>
        </div>
        {calendario}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {overdue.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-border bg-white">
          <div className="flex items-center gap-2 border-b border-border bg-background px-4 py-2.5 md:px-5">
            <Icon name="triangle-alert" size={15} className="text-destructive-700" />
            <h3 className="text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
              Vacunas vencidas ({overdue.length})
            </h3>
          </div>
          {overdue.map((r) => (
            <VacunaAlertRow
              key={r._uuid}
              row={r}
              kind="overdue"
              animals={animals}
              onDetail={onDetail}
              onEdit={onEdit}
              canWrite={canWrite}
            />
          ))}
        </section>
      )}
      {upcoming.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-border bg-white">
          <div className="flex items-center gap-2 border-b border-border bg-background px-4 py-2.5 md:px-5">
            <Icon name="calendar" size={15} className="text-muted-foreground" />
            <h3 className="text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
              Próximas vacunaciones — 30 días ({upcoming.length})
            </h3>
          </div>
          {upcoming.map((r) => (
            <VacunaAlertRow
              key={r._uuid}
              row={r}
              kind="upcoming"
              animals={animals}
              onDetail={onDetail}
              onEdit={onEdit}
              canWrite={canWrite}
            />
          ))}
        </section>
      )}
      {calendario}
    </div>
  )
}

// ── HistorialTab ──────────────────────────────────────────────────────────
function HistorialTab({
  historial,
  animals,
  vets,
  onNew,
  onEdit,
  onDelete,
  onImportCsv,
  canWrite,
  canDelete,
  canImportCsv,
  canExportCsv,
  canExport,
  isBlocked,
  isReadOnly,
  onBlocked,
  onPastDue,
  onToast,
}: {
  historial: VacunaRecord[]
  animals: AnimalSimple[]
  vets: Usuario[]
  onNew: (animalId?: string) => void
  onEdit: (r: VacunaRecord) => void
  onDelete: (r: VacunaRecord) => void
  onImportCsv?: () => void
  canWrite?: boolean
  canDelete?: boolean
  canImportCsv?: boolean
  canExportCsv?: boolean
  canExport?: boolean
  isBlocked?: boolean
  isReadOnly?: boolean
  onBlocked?: () => void
  onPastDue?: () => void
  onToast?: (text: string, kind?: 'ok' | 'error') => void
}) {
  const fmtCOP = (v?: number | null) => (v != null ? `$${Number(v).toLocaleString('es-CO')}` : '—')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [exportBusy, setExportBusy] = useState(false)
  const [showExportReq, setShowExportReq] = useState(false)

  useEffect(() => {
    setPage(1)
  }, [q])

  const animalMap = useMemo(() => new Map(animals.map((a) => [a._uuid, a])), [animals])
  const vetMap = useMemo(() => new Map(vets.map((v) => [v._uuid, v.nombre])), [vets])

  const filtered = useMemo(() => {
    let rows = [...historial]
    if (q) {
      const t = q.toLowerCase()
      rows = rows.filter((r) => {
        const a = animalMap.get(r.animalId)
        return (
          r.vacuna.toLowerCase().includes(t) ||
          a?.nombre.toLowerCase().includes(t) ||
          a?.id.toLowerCase().includes(t)
        )
      })
    }
    return rows.sort((a, b) => b.aplicada.localeCompare(a.aplicada))
  }, [historial, q, animalMap])

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize)
  const hasActions = canWrite || canDelete

  const RESULTADO_TONE: Record<string, 'success' | 'error' | 'neutral'> = {
    exitoso: 'success',
    reacción: 'error',
    pendiente: 'neutral',
  }

  const thCls =
    'bg-background border-b border-border text-left px-4 py-2.5 text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground whitespace-nowrap'

  return (
    <div className="flex flex-col gap-4">
      {/* Toolbar */}
      <div className="flex flex-col gap-2 min-[900px]:flex-row min-[900px]:items-center min-[900px]:justify-between w-full shrink-0">
        <div className="flex-1 min-w-0 min-[900px]:min-w-[240px] min-[900px]:max-w-[600px]">
          <SearchField
            className="max-md:h-12 max-md:rounded-xl"
            placeholder="Buscar animal o vacuna…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <Button
            variant="secondary"
            size="md"
            iconLeft={<Icon name="x" size={15} />}
            disabled={!q}
            onClick={() => setQ('')}
          >
            <span className="hidden sm:inline">Limpiar</span>
          </Button>
          {canImportCsv && onImportCsv && <ImportButton onClick={onImportCsv} />}
          {canExportCsv && (
            <ExportButton
              disabled={filtered.length === 0 || exportBusy}
              onClick={async () => {
                if (isBlocked) {
                  onBlocked?.()
                  return
                }
                if (isReadOnly) {
                  onPastDue?.()
                  return
                }
                if (!canExport) {
                  onToast?.(EXPORT_ROLE_BLOCKED_MSG, 'error')
                  return
                }
                // Same request/check/consume flow for every role, admin
                // included: skipping it for admins meant an admin's export
                // never touched the backend at all (audit 2.13 follow-up).
                setExportBusy(true)
                const { approved, id } = await checkExportApproval('salud')
                setExportBusy(false)
                if (!approved) {
                  setShowExportReq(true)
                  return
                }
                vacTriggerDownload(
                  `salud_animal_${new Date().toISOString().slice(0, 10)}.csv`,
                  vacunasToCSV(filtered, animals, vets),
                )
                onToast?.(`Exportadas ${filtered.length} filas a CSV`)
                logCsvActivity('exportacion', 'salud', filtered.length)
                if (id) consumeExportApproval(id)
              }}
            />
          )}
        </div>
      </div>

      {historial.length === 0 ? (
        <div className="rounded-xl border border-border bg-white">
          <EmptyState
            icon={<Icon name="syringe" size={36} className="text-muted-foreground/40" />}
            action={
              canWrite ? (
                <Button
                  variant="primary"
                  size="md"
                  iconLeft={<Icon name="plus" size={15} />}
                  className="mt-2"
                  onClick={() => onNew()}
                >
                  Registrar vacuna
                </Button>
              ) : undefined
            }
          >
            <p className="text-base font-semibold text-foreground">No hay vacunas registradas</p>
            <p>Registra la primera vacunación para verla aquí.</p>
          </EmptyState>
        </div>
      ) : (
        <>
          <p className="text-xs text-muted-foreground shrink-0">
            {filtered.length !== historial.length
              ? `${filtered.length} de ${historial.length} registros`
              : `${historial.length} ${historial.length === 1 ? 'registro' : 'registros'} en total`}
          </p>

          {/* Mobile cards */}
          <div className="lg:hidden space-y-3">
            {filtered.length === 0 ? (
              <div className="py-16 text-center text-sm text-muted-foreground">
                <p className="text-base font-semibold mb-1">Sin resultados</p>
                <Button variant="ghost" size="sm" className="mt-2" onClick={() => setQ('')}>
                  Limpiar
                </Button>
              </div>
            ) : (
              paginated.map((r) => {
                const a = animalMap.get(r.animalId)
                const proxRel = r.proximaAplicada ? null : relDays(r.proxima)
                return (
                  <div
                    key={r._uuid}
                    className="bg-white border border-border rounded-xl p-4 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-foreground text-sm inline-flex items-center gap-0">
                          {r.vacuna}
                          <DirtyIndicator isDirty={r._dirty} />
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {a?.nombre ?? '—'} · <span className="font-mono">{a?.id ?? '—'}</span>
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <Badge tone={RESULTADO_TONE[r.resultado] ?? 'neutral'}>
                          Dosis: {RESULT_LABEL[r.resultado] ?? r.resultado}
                        </Badge>
                        <span className="inline-flex items-center gap-1 text-2xs text-muted-foreground">
                          Próxima: <NextDoseBadge r={r} />
                        </span>
                      </div>
                    </div>
                    <div className="text-xs space-y-1 pt-2 border-t border-border">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Aplicada</span>
                        <span>{fmtDateTime(r.aplicada)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Próxima</span>
                        <span
                          className={cn(
                            proxRel?.kind === 'overdue' && 'text-destructive-700 font-semibold',
                            (proxRel?.kind === 'today' || proxRel?.kind === 'tomorrow') &&
                              'text-warning-700 font-semibold',
                          )}
                        >
                          {fmtDate(r.proxima)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Dosis</span>
                        <span>
                          {fmtQty(r.dosis)} {r.unidad}
                        </span>
                      </div>
                      {r.treatment_cost != null && (
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Costo</span>
                          <span>{fmtCOP(r.treatment_cost)}</span>
                        </div>
                      )}
                      {vetMap.get(r.veterinario) && (
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Veterinario</span>
                          <span>{vetMap.get(r.veterinario)}</span>
                        </div>
                      )}
                    </div>
                    {hasActions && (
                      <div className="flex gap-2 pt-2 border-t border-border">
                        {canWrite && (
                          <Button
                            variant="secondary"
                            size="sm"
                            iconLeft={<Icon name="pencil" size={14} />}
                            className="flex-1 max-md:min-h-12"
                            onClick={() => onEdit(r)}
                          >
                            Editar
                          </Button>
                        )}
                        {canDelete && (
                          <Button
                            variant="danger"
                            size="sm"
                            iconLeft={<Icon name="trash-2" size={14} />}
                            className="flex-1 max-md:min-h-12"
                            onClick={() => onDelete(r)}
                          >
                            Eliminar
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                )
              })
            )}
            <Pagination
              total={filtered.length}
              pageSize={pageSize}
              page={page}
              onPage={setPage}
              onPageSize={setPageSize}
            />
          </div>

          {/* Desktop table */}
          <div className="hidden lg:flex lg:flex-col flex-1 min-h-0 bg-white border border-border rounded-xl overflow-hidden">
            <div className="overflow-auto flex-1 min-h-0">
              <table className="w-full border-collapse text-sm">
                <thead className="sticky top-0 z-[35]">
                  <tr>
                    <th className={cn(thCls, colMinWidth('Animal'))}>Animal</th>
                    <th className={cn(thCls, colMinWidth('Vacuna'))}>Vacuna</th>
                    <th className={cn(thCls, colMinWidth('Aplicada'))}>Aplicada</th>
                    <th className={cn(thCls, colMinWidth('Próxima dosis'))}>Próxima dosis</th>
                    <th className={cn(thCls, colMinWidth('Dosis'))}>Dosis</th>
                    <th className={cn(thCls, colMinWidth('Dosis aplicada'))}>Dosis aplicada</th>
                    <th className={cn(thCls, colMinWidth('Estado próxima dosis'))}>
                      Estado próxima dosis
                    </th>
                    <th className={cn(thCls, colMinWidth('Veterinario'))}>Veterinario</th>
                    {hasActions && (
                      <th
                        className={cn(
                          'bg-background border-b border-border text-right px-4 py-2.5 text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground whitespace-nowrap',
                          colMinWidth('Acciones'),
                        )}
                      >
                        Acciones
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {filtered.length === 0 ? (
                    <tr>
                      <td
                        colSpan={9}
                        className="px-4 py-16 text-center text-sm text-muted-foreground"
                      >
                        <p className="font-semibold mb-1">Sin resultados</p>
                        <Button variant="ghost" size="sm" className="mt-2" onClick={() => setQ('')}>
                          Limpiar
                        </Button>
                      </td>
                    </tr>
                  ) : (
                    paginated.map((r) => {
                      const a = animalMap.get(r.animalId)
                      const proxRel = r.proximaAplicada ? null : relDays(r.proxima)
                      return (
                        <tr
                          key={r._uuid}
                          className="border-b border-muted last:border-0 hover:bg-background transition-colors duration-[120ms]"
                        >
                          <td className="px-4 py-3.5">
                            <p className="font-semibold text-foreground">{a?.nombre ?? '—'}</p>
                            <p className="text-xs text-muted-foreground font-mono mt-0.5">
                              {a?.id ?? '—'}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 font-medium">
                            <span className="inline-flex items-center gap-0">
                              {r.vacuna}
                              <DirtyIndicator isDirty={r._dirty} />
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-sm whitespace-nowrap">
                            {fmtDateTime(r.aplicada)}
                          </td>
                          <td className="px-4 py-3.5 text-sm whitespace-nowrap">
                            <span
                              className={cn(
                                proxRel?.kind === 'overdue' && 'text-destructive-700 font-semibold',
                                (proxRel?.kind === 'today' || proxRel?.kind === 'tomorrow') &&
                                  'text-warning-700 font-semibold',
                              )}
                            >
                              {fmtDate(r.proxima)}
                              {proxRel && (
                                <span className="block text-[10px] font-normal opacity-70">
                                  {proxRel.text}
                                </span>
                              )}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-sm whitespace-nowrap">
                            {fmtQty(r.dosis)} {r.unidad}
                          </td>
                          <td className="px-4 py-3.5">
                            <Badge tone={RESULTADO_TONE[r.resultado] ?? 'neutral'}>
                              {RESULT_LABEL[r.resultado] ?? r.resultado}
                            </Badge>
                          </td>
                          <td className="px-4 py-3.5">
                            <NextDoseBadge r={r} />
                          </td>
                          <td className="px-4 py-3.5 text-sm text-muted-foreground whitespace-nowrap">
                            {vetMap.get(r.veterinario) ?? '—'}
                          </td>
                          {hasActions && (
                            <td className="px-4 py-3.5 text-right whitespace-nowrap">
                              {canWrite && (
                                <IconButton
                                  variant="ghost"
                                  size="sm"
                                  aria-label="Editar"
                                  title="Editar"
                                  onClick={() => onEdit(r)}
                                >
                                  <Icon name="pencil" size={15} />
                                </IconButton>
                              )}
                              {canDelete && (
                                <IconButton
                                  variant="ghost"
                                  size="sm"
                                  aria-label="Eliminar"
                                  title="Eliminar"
                                  className="text-destructive enabled:hover:bg-destructive-100 enabled:hover:text-destructive"
                                  onClick={() => onDelete(r)}
                                >
                                  <Icon name="trash-2" size={15} />
                                </IconButton>
                              )}
                            </td>
                          )}
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              total={filtered.length}
              pageSize={pageSize}
              page={page}
              onPage={setPage}
              onPageSize={setPageSize}
            />
          </div>
        </>
      )}

      {showExportReq && (
        <ExportRequestModal
          module="salud"
          rowCount={filtered.length}
          onClose={() => setShowExportReq(false)}
        />
      )}
    </div>
  )
}

// ── FilterPopover ──────────────────────────────────────────────────────────
const inputPopCls =
  'w-full h-8 px-2.5 text-xs border border-border rounded-md focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring'

function FilterPopover({
  colLabel,
  kind,
  options = [],
  value,
  onChange,
  onClose,
  minDate,
}: {
  colLabel: string
  kind: FilterKind
  options?: string[]
  value: ColFilterVal
  onChange: (v: ColFilterVal) => void
  onClose: () => void
  minDate?: string
}) {
  const foot = (onClear: () => void) => (
    <div className="flex justify-between border-t border-border pt-2 mt-1">
      <button
        onClick={onClear}
        className="text-xs font-semibold text-muted-foreground px-1.5 py-1 rounded hover:bg-muted cursor-pointer"
      >
        Limpiar
      </button>
      <button
        onClick={onClose}
        className="text-xs font-semibold text-accent px-1.5 py-1 rounded hover:bg-muted cursor-pointer"
      >
        Listo
      </button>
    </div>
  )
  const baseBox =
    'absolute top-full left-0 mt-1.5 z-40 min-w-[220px] bg-white border border-border rounded-xl shadow-lg p-2.5 flex flex-col gap-1.5'
  const ttl =
    'text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground px-1.5 pt-1 pb-0.5'

  if (kind === 'text')
    return (
      <div className={baseBox}>
        <p className={ttl}>Contiene</p>
        <input
          autoFocus
          placeholder="Filtrar…"
          value={(value as string) || ''}
          onChange={(e) => onChange(e.target.value)}
          className={inputPopCls}
        />
        {foot(() => onChange(''))}
      </div>
    )
  if (kind === 'daterange') {
    const v = (value as DateRangeFilter) || { from: '', to: '' }
    return (
      <div className={baseBox}>
        <p className={ttl}>Rango de fechas</p>
        <div className="flex flex-col gap-1.5">
          <input
            type="date"
            value={v.from}
            min={minDate}
            onChange={(e) => onChange({ ...v, from: e.target.value })}
            className={inputPopCls}
          />
          <input
            type="date"
            value={v.to}
            min={minDate ?? v.from}
            onChange={(e) => onChange({ ...v, to: e.target.value })}
            className={inputPopCls}
          />
        </div>
        {foot(() => onChange({ from: '', to: '' }))}
      </div>
    )
  }
  if (kind === 'numrange') {
    const v = (value as NumRangeFilter) || { min: '', max: '' }
    return (
      <div className={baseBox}>
        <p className={ttl}>Rango</p>
        <div className="flex flex-col gap-1.5">
          <NumberInput
            bare
            decimals={0}
            placeholder="Mín"
            value={v.min}
            onValueChange={(nv) => onChange({ ...v, min: nv })}
            className={inputPopCls}
          />
          <NumberInput
            bare
            decimals={0}
            placeholder="Máx"
            value={v.max}
            onValueChange={(nv) => onChange({ ...v, max: nv })}
            className={inputPopCls}
          />
        </div>
        {foot(() => onChange({ min: '', max: '' }))}
      </div>
    )
  }
  const sel = Array.isArray(value) ? value : []
  const toggle = (opt: string) =>
    onChange(sel.includes(opt) ? sel.filter((s) => s !== opt) : [...sel, opt])
  return (
    <div className={baseBox}>
      <p className={ttl}>{colLabel}</p>
      <div className="max-h-60 overflow-y-auto flex flex-col">
        {options.map((opt) => (
          <Checkbox
            key={opt}
            checked={sel.includes(opt)}
            onCheckedChange={() => toggle(opt)}
            label={opt}
            className="px-2 py-1.5 rounded-md hover:bg-muted"
          />
        ))}
      </div>
      {foot(() => onChange([]))}
    </div>
  )
}

// ── ThSortable ─────────────────────────────────────────────────────────────
interface ThSortableProps {
  col: string
  label: string
  sortKey: string | null
  sortDir: 'asc' | 'desc'
  onSort: (k: string) => void
  filterKind?: FilterKind
  filterOpts?: string[]
  filterValue: ColFilterVal
  onFilterChange: (col: string, v: ColFilterVal) => void
  openFilter: string | null
  setOpenFilter: (k: string | null) => void
  className?: string
  minDate?: string
}

function ThSortable({
  col,
  label,
  sortKey,
  sortDir,
  onSort,
  filterKind,
  filterOpts,
  filterValue,
  onFilterChange,
  openFilter,
  setOpenFilter,
  className,
  minDate,
}: ThSortableProps) {
  const isActive = sortKey === col
  const open = openFilter === col
  const hasFilter =
    filterKind &&
    ((filterKind === 'text' && !!filterValue) ||
      (filterKind === 'multi' && Array.isArray(filterValue) && filterValue.length > 0) ||
      (filterKind === 'daterange' &&
        filterValue != null &&
        ((filterValue as DateRangeFilter).from || (filterValue as DateRangeFilter).to)) ||
      (filterKind === 'numrange' &&
        filterValue != null &&
        ((filterValue as NumRangeFilter).min || (filterValue as NumRangeFilter).max)))
  return (
    <th
      className={cn(
        'bg-background border-b border-border text-left',
        colMinWidth(label, { kind: filterKind }),
        className,
      )}
    >
      <div className="relative inline-flex items-center gap-1 px-4 py-2.5">
        <button
          onClick={() => onSort(col)}
          className={cn(
            'inline-flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-[0.06em] cursor-pointer whitespace-nowrap transition-colors duration-[120ms]',
            isActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {label}
          <span className="inline-flex flex-col text-[9px] leading-[1]">
            <span className={isActive && sortDir === 'asc' ? 'opacity-100' : 'opacity-40'}>▲</span>
            <span className={isActive && sortDir === 'desc' ? 'opacity-100' : 'opacity-40'}>▼</span>
          </span>
        </button>
        {filterKind && (
          <button
            onClick={(e) => {
              e.stopPropagation()
              setOpenFilter(open ? null : col)
            }}
            aria-label={`Filtrar ${label}`}
            className={cn(
              'w-5 h-5 rounded inline-flex items-center justify-center cursor-pointer transition-colors duration-[120ms]',
              hasFilter
                ? 'text-accent bg-accent-100'
                : 'text-muted-foreground hover:bg-border hover:text-foreground',
            )}
          >
            <Icon name="filter" size={13} strokeWidth={1.8} />
          </button>
        )}
        {open && (
          <FilterPopover
            colLabel={label}
            kind={filterKind!}
            options={filterOpts}
            value={filterValue}
            onChange={(v) => onFilterChange(col, v)}
            onClose={() => setOpenFilter(null)}
            minDate={minDate}
          />
        )}
      </div>
    </th>
  )
}

// ── PorAnimalTab ──────────────────────────────────────────────────────────
function buildAnimalSummary(animal: AnimalSimple, historial: VacunaRecord[]) {
  const own = historial.filter((h) => h.animalId === animal._uuid)
  const sorted = [...own].sort((a, b) => (a.aplicada < b.aplicada ? 1 : -1))
  const ultima = sorted[0]?.aplicada || null
  const next = own
    .filter((h) => !h.proximaAplicada)
    .map((h) => ({ p: h.proxima, d: parseISO(h.proxima), vacuna: h.vacuna }))
    .filter((x) => x.d && x.d >= TODAY)
    .sort((a, b) => a.d!.getTime() - b.d!.getTime())
  const hasExpired = own.some((h) => isNextDoseExpired(h))
  const hasDueSoon = own.some((h) => isNextDoseDueWithin(h, 30))
  return {
    total: own.length,
    ultima,
    proxima: next[0]?.p || null,
    proximaVacuna: next[0]?.vacuna || null,
    hasExpired,
    hasDueSoon,
  }
}

function AnimalStateBadge({ estado }: { estado: string }) {
  const tones: Record<string, 'success' | 'error' | 'warning' | 'info' | 'neutral'> = {
    Saludable: 'success',
    Enfermo: 'error',
    'En cuarentena': 'warning',
    'En tratamiento': 'info',
    'Vacunación pendiente': 'neutral',
    'Recién nacido': 'info',
  }
  return <Badge tone={tones[estado] ?? 'neutral'}>{estado}</Badge>
}

function PorAnimalTab({
  historial,
  animals,
  animalesLoading,
  onNew,
  canWrite,
  onDetail,
}: {
  historial: VacunaRecord[]
  animals: AnimalSimple[]
  animalesLoading?: boolean
  onNew: (animalId?: string) => void
  canWrite?: boolean
  onDetail: (a: AnimalSimple) => void
}) {
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [colFilters, setColFilters] = useState<Record<string, ColFilterVal>>({})
  const [sortKey, setSortKey] = useState<string | null>(null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [openFilter, setOpenFilter] = useState<string | null>(null)

  useEffect(() => {
    setPage(1)
  }, [q])

  const base = useMemo(() => animals.filter((a) => a.estado !== 'Fallecido'), [animals])

  const todayStr = new Date().toISOString().slice(0, 10)
  const especieOpts = useMemo(
    () => [...new Set(base.map((a) => a.especie))].filter(Boolean).sort(),
    [base],
  )
  const razaOpts = useMemo(
    () => [...new Set(base.map((a) => a.raza).filter(Boolean))].sort(),
    [base],
  )
  const estadoOpts = useMemo(
    () => [...new Set(base.map((a) => a.estado))].filter(Boolean).sort(),
    [base],
  )

  const setColFilter = (col: string, val: ColFilterVal) =>
    setColFilters((f) => ({ ...f, [col]: val }))

  const onSort = (k: string) => {
    if (sortKey === k) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else {
      setSortKey(k)
      setSortDir('asc')
    }
  }

  const filtered = useMemo(() => {
    let rows = base.map((a) => ({ a, s: buildAnimalSummary(a, historial) }))
    if (q) {
      const t = q.toLowerCase()
      rows = rows.filter(
        ({ a }) =>
          a.nombre.toLowerCase().includes(t) ||
          a.id.toLowerCase().includes(t) ||
          a.especie.toLowerCase().includes(t),
      )
    }
    for (const [col, val] of Object.entries(colFilters)) {
      if (!val || (Array.isArray(val) && val.length === 0)) continue
      if (typeof val === 'string' && !val.trim()) continue
      rows = rows.filter(({ a, s }) => {
        switch (col) {
          case 'nombre':
            return a.nombre.toLowerCase().includes((val as string).toLowerCase())
          case 'especie':
            return (val as string[]).includes(a.especie)
          case 'raza':
            return (val as string[]).includes(a.raza ?? '')
          case 'estado':
            return (val as string[]).includes(a.estado)
          case 'total': {
            const nr = val as NumRangeFilter
            if (nr.min !== '' && s.total < Number(nr.min)) return false
            if (nr.max !== '' && s.total > Number(nr.max)) return false
            return true
          }
          case 'proximaVacuna':
            return (s.proximaVacuna ?? '').toLowerCase().includes((val as string).toLowerCase())
          case 'proxima': {
            const dr = val as DateRangeFilter
            const d = s.proxima ?? ''
            if (dr.from && d < dr.from) return false
            if (dr.to && d > dr.to) return false
            return true
          }
          default:
            return true
        }
      })
    }
    rows.sort((x, y) => {
      let av: string | number = x.a.nombre
      let bv: string | number = y.a.nombre
      switch (sortKey) {
        case 'nombre':
          av = x.a.nombre
          bv = y.a.nombre
          break
        case 'especie':
          av = x.a.especie
          bv = y.a.especie
          break
        case 'raza':
          av = x.a.raza ?? ''
          bv = y.a.raza ?? ''
          break
        case 'estado':
          av = x.a.estado
          bv = y.a.estado
          break
        case 'total':
          av = x.s.total
          bv = y.s.total
          break
        case 'proximaVacuna':
          av = x.s.proximaVacuna ?? ''
          bv = y.s.proximaVacuna ?? ''
          break
        case 'proxima':
          av = x.s.proxima ?? ''
          bv = y.s.proxima ?? ''
          break
      }
      const cmp =
        typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : String(av).localeCompare(String(bv), 'es')
      return sortDir === 'asc' ? cmp : -cmp
    })
    return rows.map(({ a }) => a)
  }, [base, q, colFilters, historial, sortKey, sortDir])

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize)
  const hasFilter =
    !!q ||
    Object.values(colFilters).some((v) => {
      if (v == null || v === '') return false
      if (Array.isArray(v)) return v.length > 0
      if (typeof v === 'object') {
        if ('from' in v || 'to' in v)
          return !!(v as DateRangeFilter).from || !!(v as DateRangeFilter).to
        if ('min' in v || 'max' in v)
          return !!(v as NumRangeFilter).min || !!(v as NumRangeFilter).max
      }
      return true
    })

  function clearFilters() {
    setQ('')
    setColFilters({})
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Toolbar */}
      <div className="flex flex-col gap-2 min-[900px]:flex-row min-[900px]:items-center min-[900px]:justify-between w-full shrink-0">
        <div className="flex-1 min-w-0 min-[900px]:min-w-[240px] min-[900px]:max-w-[600px]">
          <SearchField
            className="max-md:h-12 max-md:rounded-xl"
            placeholder="Buscar nombre, código o especie…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <Button
            variant="secondary"
            size="md"
            iconLeft={<Icon name="x" size={15} />}
            disabled={!hasFilter}
            onClick={clearFilters}
          >
            <span className="hidden sm:inline">Limpiar filtros</span>
          </Button>
        </div>
      </div>
      {/* Mobile cards */}
      <div className="lg:hidden space-y-3">
        {animalesLoading && animals.length === 0 ? (
          <div className="py-16 text-center text-sm text-muted-foreground">
            <Icon name="loader-circle" size={20} className="animate-spin mx-auto mb-2" />
            <p>Cargando animales…</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center text-sm text-muted-foreground">
            <p className="text-base font-semibold mb-1">Sin resultados</p>
            <p>Ajusta los filtros para ver animales.</p>
            {hasFilter && (
              <Button variant="ghost" size="sm" className="mt-3" onClick={clearFilters}>
                Limpiar filtros
              </Button>
            )}
          </div>
        ) : (
          paginated.map((a) => {
            const s = buildAnimalSummary(a, historial)
            return (
              <div key={a._uuid} className="bg-white border border-border rounded-xl p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <button
                      type="button"
                      onClick={() => onDetail(a)}
                      className="font-semibold text-foreground hover:text-primary hover:underline underline-offset-2 cursor-pointer transition-colors duration-[120ms] text-left"
                    >
                      {a.nombre}
                    </button>
                    <p className="text-xs text-muted-foreground font-mono">
                      {a.id} · {a.especie}
                    </p>
                  </div>
                  <AnimalStateBadge estado={a.estado} />
                </div>
                <div className="text-xs space-y-1 pt-2 border-t border-border">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Vacunas</span>
                    <span className="font-semibold">{s.total}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Próxima vacuna</span>
                    <span>{s.proximaVacuna || '—'}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">Próxima</span>
                    <span
                      className={cn(
                        'text-right',
                        s.hasExpired && 'text-destructive-700 font-semibold',
                        s.hasDueSoon && 'text-warning-700 font-semibold',
                      )}
                    >
                      {fmtDate(s.proxima ?? '')}
                    </span>
                  </div>
                </div>
                {canWrite && (
                  <div className="flex gap-2 pt-2 border-t border-border">
                    <Button
                      variant="secondary"
                      size="sm"
                      iconLeft={<Icon name="syringe" size={14} />}
                      className="flex-1 max-md:min-h-12"
                      onClick={() => onNew(a._uuid)}
                    >
                      Vacuna
                    </Button>
                  </div>
                )}
              </div>
            )
          })
        )}
        <Pagination
          total={filtered.length}
          pageSize={pageSize}
          page={page}
          onPage={setPage}
          onPageSize={setPageSize}
        />
      </div>

      {/* Desktop table */}
      <div className="hidden lg:block bg-white border border-border rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead className="sticky top-0 z-[35]">
              <tr>
                <ThSortable
                  col="nombre"
                  label="Animal"
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={onSort}
                  filterKind="text"
                  filterValue={colFilters['nombre'] ?? null}
                  onFilterChange={setColFilter}
                  openFilter={openFilter}
                  setOpenFilter={setOpenFilter}
                />
                <ThSortable
                  col="especie"
                  label="Tipo"
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={onSort}
                  filterKind="multi"
                  filterOpts={especieOpts}
                  filterValue={colFilters['especie'] ?? null}
                  onFilterChange={setColFilter}
                  openFilter={openFilter}
                  setOpenFilter={setOpenFilter}
                />
                <ThSortable
                  col="raza"
                  label="Raza"
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={onSort}
                  filterKind="multi"
                  filterOpts={razaOpts}
                  filterValue={colFilters['raza'] ?? null}
                  onFilterChange={setColFilter}
                  openFilter={openFilter}
                  setOpenFilter={setOpenFilter}
                />
                <ThSortable
                  col="estado"
                  label="Estado"
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={onSort}
                  filterKind="multi"
                  filterOpts={estadoOpts}
                  filterValue={colFilters['estado'] ?? null}
                  onFilterChange={setColFilter}
                  openFilter={openFilter}
                  setOpenFilter={setOpenFilter}
                />
                <ThSortable
                  col="total"
                  label="Vacunas"
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={onSort}
                  filterKind="numrange"
                  filterValue={colFilters['total'] ?? null}
                  onFilterChange={setColFilter}
                  openFilter={openFilter}
                  setOpenFilter={setOpenFilter}
                  className="text-right"
                />
                <ThSortable
                  col="proximaVacuna"
                  label="Próxima vacuna"
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={onSort}
                  filterKind="text"
                  filterValue={colFilters['proximaVacuna'] ?? null}
                  onFilterChange={setColFilter}
                  openFilter={openFilter}
                  setOpenFilter={setOpenFilter}
                />
                <ThSortable
                  col="proxima"
                  label="Próxima dosis"
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={onSort}
                  filterKind="daterange"
                  filterValue={colFilters['proxima'] ?? null}
                  onFilterChange={setColFilter}
                  openFilter={openFilter}
                  setOpenFilter={setOpenFilter}
                  minDate={todayStr}
                />
                <th
                  className={cn(
                    'bg-background border-b border-border text-right px-4 py-2.5 text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground whitespace-nowrap',
                    colMinWidth('Acciones'),
                  )}
                >
                  Acciones
                </th>
              </tr>
            </thead>
            <tbody>
              {animalesLoading && animals.length === 0 ? (
                <tr>
                  <td colSpan={8}>
                    <div className="py-16 text-center text-sm text-muted-foreground">
                      <Icon name="loader-circle" size={20} className="animate-spin mx-auto mb-2" />
                      <p>Cargando animales…</p>
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.length === 0 && (
                  <tr>
                    <td colSpan={8}>
                      <div className="py-16 text-center text-sm text-muted-foreground">
                        <p className="text-base font-semibold mb-1">Sin resultados</p>
                        <p>Ajusta los filtros para ver animales.</p>
                        {hasFilter && (
                          <Button variant="ghost" size="sm" className="mt-3" onClick={clearFilters}>
                            Limpiar filtros
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              )}
              {paginated.map((a) => {
                const s = buildAnimalSummary(a, historial)
                return (
                  <tr
                    key={a._uuid}
                    className="border-b border-muted last:border-0 hover:bg-background transition-colors duration-[120ms]"
                  >
                    <td className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => onDetail(a)}
                        className="font-semibold text-foreground hover:text-primary hover:underline underline-offset-2 cursor-pointer transition-colors duration-[120ms] text-left"
                      >
                        {a.nombre}
                      </button>
                    </td>
                    <td className="px-4 py-3.5 text-sm">
                      <p>{a.especie}</p>
                      <p className="text-xs text-muted-foreground font-mono mt-0.5">{a.id}</p>
                    </td>
                    <td className="px-4 py-3.5 text-sm">{a.raza || '—'}</td>
                    <td className="px-4 py-3.5">
                      <AnimalStateBadge estado={a.estado} />
                    </td>
                    <td className="px-4 py-3.5 text-right font-semibold">{s.total}</td>
                    <td className="px-4 py-3.5 text-sm">{s.proximaVacuna || '—'}</td>
                    <td className="px-4 py-3.5 text-sm whitespace-nowrap">
                      <span
                        className={cn(
                          s.hasExpired && 'text-destructive-700 font-semibold',
                          s.hasDueSoon && 'text-warning-700 font-semibold',
                        )}
                      >
                        {fmtDate(s.proxima ?? '')}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      {canWrite && (
                        <IconButton
                          variant="ghost"
                          size="sm"
                          aria-label="Registrar vacuna"
                          title="Registrar vacuna"
                          className="text-primary"
                          onClick={() => onNew(a._uuid)}
                        >
                          <Icon name="syringe" size={15} />
                        </IconButton>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <Pagination
          total={filtered.length}
          pageSize={pageSize}
          page={page}
          onPage={setPage}
          onPageSize={setPageSize}
        />
      </div>
    </div>
  )
}

// ── DatePickerInput ───────────────────────────────────────────────────────
const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
]
const DAY_NAMES_ES = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sa', 'Do']

function DatePickerInput({
  value,
  onChange,
  max,
  className,
}: {
  value: string
  onChange: (v: string) => void
  max?: string
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const parsed = value ? new Date(value + 'T12:00:00') : null
  const today = new Date()
  const [viewYear, setVY] = useState(parsed?.getFullYear() ?? today.getFullYear())
  const [viewMonth, setVM] = useState(parsed?.getMonth() ?? today.getMonth())

  const openPicker = () => {
    setRect(triggerRef.current?.getBoundingClientRect() ?? null)
    if (parsed) {
      setVY(parsed.getFullYear())
      setVM(parsed.getMonth())
    }
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (
        !(e.target as Element)?.closest('[data-dp-drop]') &&
        !(e.target as Element)?.closest('[data-dp-trigger]')
      )
        setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const canGoNext =
    !max ||
    viewYear < parseInt(max.slice(0, 4)) ||
    (viewYear === parseInt(max.slice(0, 4)) && viewMonth < parseInt(max.slice(5, 7)) - 1)
  const prevMonth = () => (viewMonth === 0 ? (setVY((y) => y - 1), setVM(11)) : setVM((m) => m - 1))
  const nextMonth = () => {
    if (!canGoNext) return
    if (viewMonth === 11) {
      setVY((y) => y + 1)
      setVM(0)
    } else {
      setVM((m) => m + 1)
    }
  }
  const firstDow = (new Date(viewYear, viewMonth, 1).getDay() + 6) % 7
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
  const cells: (number | null)[] = [
    ...Array(firstDow).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ]

  const selectDay = (day: number) => {
    const mm = String(viewMonth + 1).padStart(2, '0')
    const dd = String(day).padStart(2, '0')
    onChange(`${viewYear}-${mm}-${dd}`)
    setOpen(false)
  }

  const isSelected = (day: number) =>
    parsed?.getFullYear() === viewYear &&
    parsed?.getMonth() === viewMonth &&
    parsed?.getDate() === day
  const isToday = (day: number) =>
    today.getFullYear() === viewYear && today.getMonth() === viewMonth && today.getDate() === day
  const isDisabled = (day: number) => {
    if (!max) return false
    const mm = String(viewMonth + 1).padStart(2, '0')
    const dd = String(day).padStart(2, '0')
    return `${viewYear}-${mm}-${dd}` > max
  }
  const display = parsed
    ? `${String(parsed.getDate()).padStart(2, '0')}/${String(parsed.getMonth() + 1).padStart(2, '0')}/${parsed.getFullYear()}`
    : ''

  return (
    <div className="relative">
      <button
        type="button"
        ref={triggerRef}
        data-dp-trigger=""
        onClick={open ? () => setOpen(false) : openPicker}
        className={cn(
          'h-10 max-md:h-12 w-full px-3 border border-border rounded-lg text-md bg-white text-left flex items-center justify-between gap-2',
          'transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring cursor-pointer',
          open && 'border-primary ring-[3px] ring-ring',
          className,
        )}
      >
        <span className={display ? 'text-foreground' : 'text-muted-foreground'}>
          {display || 'DD/MM/AAAA'}
        </span>
        <Icon name="calendar" size={15} className="text-muted-foreground shrink-0" />
      </button>
      {open &&
        rect &&
        createPortal(
          <div
            data-dp-drop=""
            style={{
              position: 'fixed',
              top: rect.bottom + 4,
              left: rect.left,
              width: 280,
              zIndex: 9999,
            }}
            className="bg-white border border-border rounded-xl shadow-xl overflow-hidden animate-tc-fade-up"
          >
            <div className="flex items-center justify-between px-3 py-2 border-b border-border">
              <button
                type="button"
                onClick={prevMonth}
                className="p-1 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
              >
                <Icon name="chevron-left" size={16} />
              </button>
              <span className="text-sm font-semibold text-foreground select-none">
                {MONTH_NAMES_ES[viewMonth]} {viewYear}
              </span>
              <button
                type="button"
                onClick={nextMonth}
                className="p-1 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
              >
                <Icon name="chevron-right" size={16} />
              </button>
            </div>
            <div className="grid grid-cols-7 px-2 pt-2 pb-0.5">
              {DAY_NAMES_ES.map((d) => (
                <div
                  key={d}
                  className="text-center text-[11px] font-semibold text-muted-foreground py-1 select-none"
                >
                  {d}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 px-2 pb-2 gap-y-0.5">
              {cells.map((day, i) =>
                day === null ? (
                  <div key={`e-${i}`} />
                ) : (
                  <button
                    key={day}
                    type="button"
                    disabled={isDisabled(day)}
                    onMouseDown={() => !isDisabled(day) && selectDay(day)}
                    className={cn(
                      'w-8 h-8 mx-auto rounded-full text-xs font-medium flex items-center justify-center transition-colors duration-[100ms] select-none',
                      isSelected(day) && 'bg-primary text-primary-foreground',
                      !isSelected(day) &&
                        isToday(day) &&
                        'border border-primary text-primary font-semibold',
                      !isSelected(day) &&
                        !isToday(day) &&
                        !isDisabled(day) &&
                        'text-foreground hover:bg-muted cursor-pointer',
                      isDisabled(day) && 'text-muted-foreground/30 cursor-not-allowed',
                    )}
                  >
                    {day}
                  </button>
                ),
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

// ── TimePickerInput ───────────────────────────────────────────────────────
function TimePickerInput({
  value,
  onChange,
  max,
  className,
}: {
  value: string
  onChange: (v: string) => void
  max?: string
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const hourRef = useRef<HTMLDivElement>(null)
  const minRef = useRef<HTMLDivElement>(null)

  const [selH, selM] = value ? value.split(':').map(Number) : [null, null]
  const display = value || ''

  const maxH = max ? Number(max.split(':')[0]) : 23
  const maxM = max ? Number(max.split(':')[1]) : 59

  const isHourDisabled = (h: number) => max != null && h > maxH
  const isMinDisabled = (h: number | null, m: number) =>
    max != null && h != null && h === maxH && m > maxM

  const openPicker = () => {
    setRect(triggerRef.current?.getBoundingClientRect() ?? null)
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (
        !(e.target as Element)?.closest('[data-tp-drop]') &&
        !(e.target as Element)?.closest('[data-tp-trigger]')
      )
        setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  useEffect(() => {
    if (!open) return
    if (selH != null && hourRef.current) {
      const btn = hourRef.current.querySelector(`[data-h="${selH}"]`) as HTMLElement | null
      btn?.scrollIntoView({ block: 'center' })
    }
    if (selM != null && minRef.current) {
      const btn = minRef.current.querySelector(`[data-m="${selM}"]`) as HTMLElement | null
      btn?.scrollIntoView({ block: 'center' })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const pick = (h: number | null, m: number | null) => {
    const newH = h ?? selH ?? 0
    const newM = m ?? selM ?? 0
    onChange(`${String(newH).padStart(2, '0')}:${String(newM).padStart(2, '0')}`)
  }

  const itemCls = (selected: boolean, disabled: boolean) =>
    cn(
      'w-full text-center text-xs py-1.5 rounded transition-colors duration-[80ms] select-none',
      selected && 'bg-primary text-primary-foreground font-semibold',
      !selected && !disabled && 'text-foreground hover:bg-muted cursor-pointer',
      disabled && 'text-muted-foreground/30 cursor-not-allowed',
    )

  return (
    <div className={cn('relative', className)}>
      <button
        type="button"
        ref={triggerRef}
        data-tp-trigger=""
        onClick={open ? () => setOpen(false) : openPicker}
        className={cn(
          'h-10 max-md:h-12 w-full px-3 border border-border rounded-lg text-md bg-white text-left flex items-center justify-between gap-2',
          'transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring cursor-pointer',
          open && 'border-primary ring-[3px] ring-ring',
        )}
      >
        <span className={display ? 'text-foreground' : 'text-muted-foreground'}>
          {display || 'HH:MM'}
        </span>
        <Icon name="clock" size={15} className="text-muted-foreground shrink-0" />
      </button>
      {open &&
        rect &&
        createPortal(
          <div
            data-tp-drop=""
            style={{
              position: 'fixed',
              top: rect.bottom + 4,
              left: Math.min(rect.left, window.innerWidth - 168),
              width: 160,
              zIndex: 9999,
            }}
            className="bg-white border border-border rounded-xl shadow-xl overflow-hidden animate-tc-fade-up"
          >
            <div className="flex border-b border-border">
              <div className="flex-1 text-center text-[11px] font-semibold text-muted-foreground py-1.5 border-r border-border select-none">
                HH
              </div>
              <div className="flex-1 text-center text-[11px] font-semibold text-muted-foreground py-1.5 select-none">
                MM
              </div>
            </div>
            <div className="flex" style={{ height: 180 }}>
              <div
                ref={hourRef}
                className="flex-1 overflow-y-auto border-r border-border px-1 py-1 scrollbar-thin"
              >
                {Array.from({ length: 24 }, (_, h) => (
                  <button
                    key={h}
                    type="button"
                    data-h={h}
                    disabled={isHourDisabled(h)}
                    onMouseDown={() => !isHourDisabled(h) && pick(h, null)}
                    className={itemCls(selH === h, isHourDisabled(h))}
                  >
                    {String(h).padStart(2, '0')}
                  </button>
                ))}
              </div>
              <div ref={minRef} className="flex-1 overflow-y-auto px-1 py-1 scrollbar-thin">
                {Array.from({ length: 60 }, (_, m) => (
                  <button
                    key={m}
                    type="button"
                    data-m={m}
                    disabled={isMinDisabled(selH, m)}
                    onMouseDown={() => !isMinDisabled(selH, m) && pick(null, m)}
                    className={itemCls(selM === m, isMinDisabled(selH, m))}
                  >
                    {String(m).padStart(2, '0')}
                  </button>
                ))}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

// ── CustomSelect ─────────────────────────────────────────────────────────
function CustomSelect({
  value,
  onChange,
  options,
  placeholder,
  searchable,
  disabled,
}: {
  value: string
  onChange: (v: string) => void
  options: Array<{ label: string; value: string; sub?: string }>
  placeholder?: string
  searchable?: boolean
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const selected = options.find((o) => o.value === value)

  useEffect(() => {
    if (!open) {
      setSearch('')
      return
    }
    const close = (e: MouseEvent) => {
      if (
        !(e.target as Element)?.closest('[data-csel-drop]') &&
        !(e.target as Element)?.closest('[data-csel-trigger]')
      )
        setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const filtered =
    searchable && search.trim()
      ? options.filter(
          (o) =>
            o.label.toLowerCase().includes(search.toLowerCase()) ||
            (o.sub ?? '').toLowerCase().includes(search.toLowerCase()),
        )
      : options

  return (
    <div className="relative w-full">
      <button
        type="button"
        ref={triggerRef}
        data-csel-trigger=""
        disabled={disabled}
        onClick={() => {
          setRect(triggerRef.current?.getBoundingClientRect() ?? null)
          setOpen((o) => !o)
        }}
        className={cn(
          'h-10 max-md:h-12 w-full px-3 border border-border rounded-lg text-md bg-white text-left flex items-center justify-between gap-2',
          'transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring cursor-pointer',
          open && 'border-primary ring-[3px] ring-ring',
          disabled && 'opacity-50 cursor-not-allowed bg-muted',
        )}
      >
        <span className={cn('truncate', selected ? 'text-foreground' : 'text-muted-foreground')}>
          {selected?.label ?? placeholder ?? '—'}
        </span>
        <Icon
          name="chevron-down"
          size={14}
          className={cn(
            'text-muted-foreground shrink-0 transition-transform duration-200',
            open && 'rotate-180',
          )}
        />
      </button>
      {open &&
        rect &&
        createPortal(
          <div
            data-csel-drop=""
            style={{
              position: 'fixed',
              top: rect.bottom + 4,
              left: rect.left,
              width: Math.max(rect.width, 220),
              zIndex: 9999,
            }}
            className="bg-white border border-border rounded-xl shadow-xl overflow-hidden animate-tc-fade-up flex flex-col"
          >
            {searchable && (
              <div className="px-2 pt-2 pb-1 border-b border-border">
                <input
                  autoFocus
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar…"
                  className="w-full h-7 px-2 text-xs border border-border rounded focus:outline-none focus:border-primary bg-muted"
                />
              </div>
            )}
            <div className="max-h-52 overflow-y-auto">
              {filtered.length === 0 && (
                <p className="px-3 py-4 text-xs text-muted-foreground italic text-center">
                  Sin resultados
                </p>
              )}
              {filtered.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  onMouseDown={() => {
                    onChange(o.value)
                    setOpen(false)
                  }}
                  className={cn(
                    'w-full px-3 py-2 text-sm text-left cursor-pointer transition-colors duration-[100ms] flex items-center justify-between gap-2',
                    o.value === value
                      ? 'bg-primary/10 text-primary font-semibold'
                      : 'text-foreground hover:bg-muted',
                  )}
                >
                  <span className="truncate">{o.label}</span>
                  {o.sub && <span className="text-xs text-muted-foreground shrink-0">{o.sub}</span>}
                </button>
              ))}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

// ── VacunaForm ────────────────────────────────────────────────────────────
type VacunaDraft = {
  _uuid: string
  id: string
  animalId: string
  vacuna: string
  aplicada: string
  aplicadaHora: string
  dosis: string
  unidad: string
  veterinario: string
  proxima: string
  proximaAplicada: boolean
  resultado: Resultado
  treatment_cost: string
  supply_used: string
  quantity_used: string
}

function VacunaForm({
  initial,
  defaultAnimalId,
  records,
  animals,
  vets,
  onCancel,
  onSave,
  isAdmin,
  currentUserId,
  insumos,
}: {
  initial?: VacunaRecord
  defaultAnimalId?: string
  records: VacunaRecord[]
  animals: AnimalSimple[]
  vets: Usuario[]
  onCancel: () => void
  onSave: (r: VacunaRecord) => void
  isAdmin: boolean
  currentUserId: string
  insumos: Insumo[]
}) {
  const [d, setD] = useState<VacunaDraft>(() =>
    initial
      ? {
          ...initial,
          aplicada: initial.aplicada.includes('T')
            ? initial.aplicada.slice(0, 10)
            : initial.aplicada,
          aplicadaHora: initial.aplicada.includes('T') ? initial.aplicada.slice(11, 16) : '',
          dosis: String(initial.dosis),
          treatment_cost: String(initial.treatment_cost ?? ''),
          supply_used: initial.supply_used ?? '',
          quantity_used: String(initial.quantity_used ?? ''),
        }
      : {
          _uuid: '',
          id: nextId(records),
          animalId: defaultAnimalId ?? animals[0]?._uuid ?? '',
          vacuna: VACUNAS[0],
          aplicada: TODAY_ISO,
          aplicadaHora: new Date().toTimeString().slice(0, 5),
          dosis: '5',
          unidad: 'ml',
          veterinario: isAdmin ? '' : currentUserId,
          proxima: '',
          proximaAplicada: false,
          resultado: 'exitoso',
          treatment_cost: '',
          supply_used: '',
          quantity_used: '',
        },
  )
  const initialRef = useRef(d)
  const isDirty = JSON.stringify(d) !== JSON.stringify(initialRef.current)

  const set = (k: keyof VacunaDraft, v: string) => setD((p) => ({ ...p, [k]: v }))

  const vacunaInsumos = insumos.filter((i) => i.categoria === 'Vacuna' && i.cantidad > 0)
  const matchedVacInsumo = vacunaInsumos.find((i) => i.nombre === d.vacuna) ?? null
  // The dose takes up to 3 decimals (0,125 ml) and is also what the stock gives up.
  const doseNum = quantityFromClean(d.dosis)
  const stockExceeded =
    matchedVacInsumo !== null && doseNum !== null && doseNum > matchedVacInsumo.cantidad

  const valid =
    d.animalId &&
    d.vacuna.trim() &&
    d.aplicada &&
    // The applied dose already happened: a future date is never valid.
    d.aplicada <= TODAY_ISO &&
    d.proxima &&
    doseNum !== null &&
    doseNum > 0 &&
    // The treatment cost is required on create (0 is valid); an old record without
    // it stays editable.
    !isMissing(d.treatment_cost, initialRef.current.treatment_cost, !!initial) &&
    d.veterinario &&
    !stockExceeded &&
    // The supply and its quantity are only set when registering: an edit does
    // not send them (see toBackendUpdate), so it must not demand them either.
    (!!initial || ((!d.supply_used || !!d.quantity_used) && (!d.quantity_used || !!d.supply_used)))

  const fldCls = cn(
    'w-full h-10 max-md:h-12 px-3 border border-border rounded-lg text-md text-foreground bg-white',
    'transition-[border-color,box-shadow] duration-[120ms]',
    'focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring',
  )
  const lblCls = 'text-xs font-semibold text-muted-foreground'
  const row = (lbl: string, children: React.ReactNode, required = false) => (
    <div className="flex flex-col gap-1.5">
      <label className={lblCls}>
        {lbl}
        {required && <span className="text-destructive ml-0.5">*</span>}
      </label>
      {children}
    </div>
  )
  return (
    <>
      <div className="flex items-start justify-between gap-3 px-4 pt-5 pb-3 md:px-6 shrink-0">
        <div className="flex min-w-0 items-center gap-3.5">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary">
            <Icon name="syringe" size={20} />
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 className="text-lg font-bold text-foreground tracking-tight">
              {initial ? 'Editar vacunación' : 'Registrar vacuna'}
            </h2>
            {defaultAnimalId ? (
              (() => {
                const a = animals.find((x) => x._uuid === d.animalId)
                if (!a) return null
                return (
                  <p className="text-sm text-muted-foreground truncate">
                    {a.nombre} · <span className="font-mono">{a.id}</span>
                    {a.especie && <> · {a.especie}</>}
                    {a.raza && <> · {a.raza}</>}
                  </p>
                )
              })()
            ) : (
              <p className="text-sm text-muted-foreground">
                {initial
                  ? 'Actualiza los detalles del registro.'
                  : 'Registra una vacunación aplicada al animal.'}
              </p>
            )}
          </div>
        </div>
        <IconButton aria-label="Cerrar" onClick={onCancel}>
          <Icon name="x" size={18} />
        </IconButton>
      </div>
      <div className="px-4 py-3 md:px-6 overflow-y-auto flex-1">
        {(() => {
          const sort = (arr: { label: string; value: string; sub?: string }[]) =>
            [...arr].sort((a, b) => a.label.localeCompare(b.label, 'es'))
          const supplyInsumos = insumos.filter((i) => i.categoria === 'Medicamento')
          const vacunaOptions = sort(
            vacunaInsumos.length > 0
              ? vacunaInsumos.map((i) => ({
                  value: i.nombre,
                  label: i.nombre,
                  sub: `${fmtQty(i.cantidad)} ${i.unidad}`,
                }))
              : VACUNAS.map((v) => ({ value: v, label: v })),
          )

          const fAnimal = !defaultAnimalId
            ? row(
                'Animal',
                <CustomSelect
                  value={d.animalId}
                  onChange={(v) => set('animalId', v)}
                  placeholder="— Seleccionar animal —"
                  searchable
                  options={sort(
                    animals.map((a) => ({
                      value: a._uuid,
                      label: a.nombre,
                      sub: `${a.id} · ${a.especie}`,
                    })),
                  )}
                />,
                true,
              )
            : null

          const fVet = row(
            'Veterinario',
            isAdmin ? (
              <CustomSelect
                value={d.veterinario}
                onChange={(v) => set('veterinario', v)}
                placeholder="— Seleccionar —"
                searchable
                options={sort(vets.map((v) => ({ value: v._uuid, label: v.nombre })))}
              />
            ) : (
              <input
                className={cn(
                  fldCls,
                  'bg-muted text-muted-foreground cursor-not-allowed opacity-60',
                )}
                type="text"
                value={vets.find((v) => v._uuid === d.veterinario)?.nombre || ''}
                disabled
                readOnly
              />
            ),
            true,
          )

          const fVacuna = row(
            'Vacuna',
            <div className="flex flex-col gap-1">
              <CustomSelect
                value={d.vacuna}
                onChange={(v) => set('vacuna', v)}
                placeholder="— Seleccionar vacuna —"
                searchable
                options={vacunaOptions}
              />
              {matchedVacInsumo && (
                <p
                  className={cn(
                    'text-xs',
                    stockExceeded ? 'text-destructive-700 font-semibold' : 'text-muted-foreground',
                  )}
                >
                  {stockExceeded ? (
                    <span className="inline-flex items-center gap-1">
                      <Icon name="alert-triangle" size={12} />
                      Dosis supera stock disponible ({fmtQty(matchedVacInsumo.cantidad)}{' '}
                      {matchedVacInsumo.unidad})
                    </span>
                  ) : (
                    `Stock disponible: ${fmtQty(matchedVacInsumo.cantidad)} ${matchedVacInsumo.unidad}`
                  )}
                </p>
              )}
            </div>,
            true,
          )

          const fDosis = row(
            'Dosis',
            <div className="flex gap-2">
              <NumberInput
                bare
                className={cn(
                  fldCls,
                  stockExceeded &&
                    'border-destructive-500 focus:border-destructive-500 focus:ring-destructive-200',
                )}
                decimals={QTY_DECIMALS}
                value={d.dosis}
                onValueChange={(nv) => set('dosis', nv)}
                style={{ flex: 1 }}
              />
              <div className="w-24 shrink-0">
                <CustomSelect
                  value={d.unidad}
                  onChange={(v) => set('unidad', v)}
                  options={UNIDADES.map((u) => ({ value: u, label: u }))}
                />
              </div>
            </div>,
            true,
          )

          const fFecha = row(
            'Fecha y hora aplicada',
            <div className="flex gap-2">
              <div className="flex-1">
                <DatePickerInput
                  value={d.aplicada}
                  onChange={(v) => {
                    set('aplicada', v)
                    if (v === TODAY_ISO) {
                      const nowTime = new Date().toTimeString().slice(0, 5)
                      if (d.aplicadaHora > nowTime) set('aplicadaHora', nowTime)
                    }
                  }}
                  max={TODAY_ISO}
                />
              </div>
              <TimePickerInput
                value={d.aplicadaHora}
                max={d.aplicada === TODAY_ISO ? new Date().toTimeString().slice(0, 5) : undefined}
                onChange={(val) => {
                  const nowTime = new Date().toTimeString().slice(0, 5)
                  set('aplicadaHora', d.aplicada === TODAY_ISO && val > nowTime ? nowTime : val)
                }}
                className="w-28 shrink-0"
              />
            </div>,
            true,
          )

          const fProxima = row(
            'Próxima dosis',
            <DatePickerInput
              value={d.proxima}
              onChange={(v) => set('proxima', v)}
              className="w-full"
            />,
            true,
          )

          // Independent of the first dose's result: only the next-dose date and
          // this flag decide whether the record is overdue or due soon.
          const fProximaAplicada = row(
            'Próxima dosis aplicada',
            <CustomSelect
              value={d.proximaAplicada ? 'Sí' : 'No'}
              onChange={(v) => setD((p) => ({ ...p, proximaAplicada: v === 'Sí' }))}
              options={[
                { value: 'No', label: 'No' },
                { value: 'Sí', label: 'Sí' },
              ]}
              disabled={!d.proxima}
            />,
          )

          // Registering discounts the stock once; an edit cannot move it again,
          // so both fields are read-only when editing.
          const fInsumo = row(
            'Insumo usado',
            <CustomSelect
              value={d.supply_used}
              onChange={(v) => set('supply_used', v)}
              placeholder="— Sin descuento de insumo —"
              disabled={!!initial}
              searchable
              options={[
                { value: '', label: '— Sin descuento de insumo —' },
                ...sort(
                  supplyInsumos.map((i) => ({
                    value: i._uuid,
                    label: i.nombre,
                    sub: `${fmtQty(i.cantidad)} ${i.unidad}`,
                  })),
                ),
              ]}
            />,
          )

          const fCantidad = row(
            initial
              ? 'Cantidad descontada'
              : `Cantidad a descontar${d.supply_used && !d.quantity_used ? ' *' : ''}`,
            <NumberInput
              bare
              className={cn(
                fldCls,
                (!d.supply_used || !!initial) && 'opacity-50 cursor-not-allowed',
              )}
              placeholder={initial ? '—' : 'Ej. 5'}
              decimals={QTY_DECIMALS}
              disabled={!d.supply_used || !!initial}
              value={d.quantity_used}
              onValueChange={(nv) => set('quantity_used', nv)}
            />,
          )

          const fCosto = row(
            'Costo del tratamiento (COP)',
            <>
              <NumberInput
                bare
                className={fldCls}
                placeholder="0"
                value={d.treatment_cost}
                onValueChange={(nv) => set('treatment_cost', nv)}
              />
              <span className="text-xs text-muted-foreground">Escribe 0 si no tuvo costo.</span>
            </>,
            true,
          )

          const fResultado = row(
            'Resultado de la dosis aplicada',
            <CustomSelect
              value={d.resultado}
              onChange={(v) => set('resultado', v as Resultado)}
              options={(initial?.resultado === 'pendiente'
                ? [...RESULTADOS, 'pendiente' as Resultado]
                : RESULTADOS
              ).map((r) => ({
                value: r,
                label:
                  r === 'reacción' ? 'Reacción adversa' : r.charAt(0).toUpperCase() + r.slice(1),
              }))}
            />,
            true,
          )

          const fields = defaultAnimalId
            ? [
                fVacuna,
                fDosis,
                fVet,
                fResultado,
                fFecha,
                fProxima,
                fProximaAplicada,
                fCosto,
                fInsumo,
                fCantidad,
              ]
            : [
                fAnimal,
                fVet,
                fVacuna,
                fDosis,
                fFecha,
                fProxima,
                fProximaAplicada,
                fCosto,
                fInsumo,
                fCantidad,
                fResultado,
              ]

          return (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-3.5">
                {fields.map((f, i) => (
                  <React.Fragment key={i}>{f}</React.Fragment>
                ))}
              </div>
              {initial && d.supply_used && (
                <p className="mt-3 text-xs text-muted-foreground">
                  El insumo y la cantidad se descontaron al registrar la vacunación y no cambian al
                  editarla. Si necesitas corregir el stock, ajústalo en Insumos.
                </p>
              )}
              <p className="mt-3 text-xs text-muted-foreground flex items-center gap-1">
                <span className="text-destructive font-medium">*</span> Los campos marcados con
                asterisco son obligatorios.
              </p>
            </>
          )
        })()}
      </div>
      <div className="flex justify-end gap-2 px-4 py-4 md:px-6 border-t border-border shrink-0 max-md:[&>button]:flex-1">
        <Button variant="secondary" iconLeft={<Icon name="x" size={16} />} onClick={onCancel}>
          Cancelar
        </Button>
        <Button
          variant="primary"
          iconLeft={<Icon name={initial ? 'save' : 'check'} size={16} />}
          disabled={!valid || (!!initial && !isDirty)}
          onClick={() =>
            valid &&
            onSave({
              ...d,
              aplicada: d.aplicada
                ? d.aplicadaHora
                  ? `${d.aplicada}T${d.aplicadaHora}:00`
                  : `${d.aplicada}T00:00:00`
                : d.aplicada,
              dosis: doseNum ?? 0,
              proxima: d.proxima || '—',
              treatment_cost: d.treatment_cost === '' ? null : Number(d.treatment_cost),
              supply_used: d.supply_used || null,
              quantity_used: d.quantity_used === '' ? null : quantityFromClean(d.quantity_used),
              is_expired: isNextDoseExpired({
                proxima: d.proxima,
                proximaAplicada: d.proximaAplicada,
              }),
              is_due_soon: isNextDoseDueWithin(
                { proxima: d.proxima, proximaAplicada: d.proximaAplicada },
                30,
              ),
            })
          }
        >
          {initial ? 'Guardar cambios' : 'Registrar'}
        </Button>
      </div>
    </>
  )
}

// ── ImportCSVModal (health/vaccines) ───────────────────────────────────────
const VAC_CSV_COLS = [
  'Animal',
  'Vacuna',
  'Fecha_aplicacion',
  'Fecha_vencimiento',
  'Proxima_aplicada',
  'Dosis',
  'Unidad',
  'Resultado',
  'Costo',
]

const RESULTADO_TO_API: Record<string, string> = {
  exitoso: 'exitoso',
  reaccion: 'reaccion',
  reacción: 'reaccion',
  'reacción adversa': 'reaccion',
  pendiente: 'pendiente',
}

function vacCsvEscape(v: unknown) {
  const s = v == null ? '' : String(v)
  return /[,"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function vacParseCSV(text: string): string[][] {
  const rows: string[][] = []
  let cur: string[] = [],
    field = '',
    inQ = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else inQ = false
      } else field += c
    } else {
      if (c === '"') inQ = true
      else if (c === ',') {
        cur.push(field)
        field = ''
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++
        cur.push(field)
        rows.push(cur)
        cur = []
        field = ''
      } else field += c
    }
  }
  if (field.length || cur.length) {
    cur.push(field)
    rows.push(cur)
  }
  return rows.filter((r) => r.some((x) => x.trim()))
}

function vacTriggerDownload(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: filename })
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

interface ParsedVacRow extends VacunaImportRow {
  _line: number
  _error: string
}

interface VacParseResult {
  filename: string
  valid: ParsedVacRow[]
  invalid: ParsedVacRow[]
  errors: string[]
}

function ImportVacunasCSVModal({
  animalCodes,
  onCancel,
  onImport,
}: {
  animalCodes: string[]
  onCancel: () => void
  onImport: (rows: VacunaImportRow[]) => Promise<VacunaImportResult>
}) {
  const [stage, setStage] = useState<'drop' | 'preview'>('drop')
  const [parsed, setParsed] = useState<VacParseResult | null>(null)
  const [drag, setDrag] = useState(false)
  const [importing, setImporting] = useState(false)
  const [backendErrors, setBackendErrors] = useState<{
    error_count: number
    error_rows: number[]
    errors: ImportRowError[]
  } | null>(null)
  const [specsOpen, setSpecsOpen] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const knownCodes = useMemo(() => new Set(animalCodes), [animalCodes])

  const template =
    VAC_CSV_COLS.join(',') +
    '\n' +
    [
      animalCodes[0] ?? 'BOV-001',
      'Aftosa',
      '2025-03-14',
      '2026-03-14',
      'No',
      '2',
      'ml',
      'exitoso',
      '25000',
    ]
      .map(vacCsvEscape)
      .join(',')

  const handleFile = (file: File) => {
    setBackendErrors(null)
    void readImportFile(file).then((res) => {
      if (!res.ok) {
        setParsed({ filename: file.name, valid: [], invalid: [], errors: [res.error] })
        setStage('preview')
        return
      }
      const text = res.text
      const rows = vacParseCSV(text)
      if (rows.length < 2) {
        setParsed({
          filename: file.name,
          valid: [],
          invalid: [],
          errors: ['El archivo está vacío o sin datos.'],
        })
        setStage('preview')
        return
      }
      const hdr = rows[0].map((h) => h.trim().toLowerCase())
      const idx = (n: string) => hdr.indexOf(n.toLowerCase())
      const cAnimal = idx('Animal')
      const cVacuna = idx('Vacuna')
      const cAplic = idx('Fecha_aplicacion')
      const cVence = idx('Fecha_vencimiento')
      const cProxApl = idx('Proxima_aplicada')
      const cDosis = idx('Dosis')
      const cUnidad = idx('Unidad')
      const cResultado = idx('Resultado')
      const cCosto = idx('Costo')

      const errors: string[] = []
      if (cAnimal < 0) errors.push("Falta columna 'Animal'.")
      if (cVacuna < 0) errors.push("Falta columna 'Vacuna'.")
      if (cAplic < 0) errors.push("Falta columna 'Fecha_aplicacion'.")
      if (cVence < 0) errors.push("Falta columna 'Fecha_vencimiento'.")

      const valid: ParsedVacRow[] = []
      const invalid: ParsedVacRow[] = []
      const seenInFile = new Map<string, number>()

      if (errors.length === 0) {
        rows.slice(1).forEach((r, i) => {
          const animal_code = (r[cAnimal] || '').trim()
          const vaccine_name = (r[cVacuna] || '').trim()
          const applied_at = (r[cAplic] || '').trim()
          const expires_at = (r[cVence] || '').trim()
          const proxAplRaw = cProxApl >= 0 ? (r[cProxApl] || '').trim().toLowerCase() : ''
          const proxAplOk = ['', 'no', 'false', '0', 'sí', 'si', 'true', '1', 'yes'].includes(
            proxAplRaw,
          )
          const next_dose_applied = ['sí', 'si', 'true', '1', 'yes'].includes(proxAplRaw)
          const dose = cDosis >= 0 ? (r[cDosis] || '').trim() : ''
          const unit = cUnidad >= 0 ? (r[cUnidad] || '').trim() : ''
          const resultadoRaw = cResultado >= 0 ? (r[cResultado] || '').trim() : ''
          const treatment_cost = cCosto >= 0 ? (r[cCosto] || '').trim() : ''
          const result = resultadoRaw
            ? (RESULTADO_TO_API[resultadoRaw.toLowerCase()] ?? resultadoRaw.toLowerCase())
            : ''

          const row: ParsedVacRow = {
            animal_code,
            vaccine_name,
            applied_at,
            expires_at,
            next_dose_applied,
            dose,
            unit,
            result,
            treatment_cost,
            _line: i + 2,
            _error: '',
          }

          const rowErrors: string[] = []
          if (!animal_code) rowErrors.push('Columna Animal: vacío — requerido')
          else if (!knownCodes.has(animal_code))
            rowErrors.push(`Columna Animal: "${animal_code}" no existe en tu finca`)
          if (!vaccine_name) rowErrors.push('Columna Vacuna: vacío — requerido')
          if (!applied_at) rowErrors.push('Columna Fecha_aplicacion: vacío — requerido')
          else if (!DATE_RE.test(applied_at))
            rowErrors.push(
              `Columna Fecha_aplicacion: "${applied_at}" no es una fecha válida (formato: YYYY-MM-DD)`,
            )
          else if (applied_at > localToday())
            rowErrors.push(
              `Columna Fecha_aplicacion: "${applied_at}" es una fecha futura — la dosis aplicada no puede ser posterior a hoy`,
            )
          if (!proxAplOk)
            rowErrors.push(
              `Columna Proxima_aplicada: "${proxAplRaw}" no reconocido — esperado: Sí o No`,
            )
          if (!expires_at) rowErrors.push('Columna Fecha_vencimiento: vacío — requerido')
          else if (!DATE_RE.test(expires_at))
            rowErrors.push(
              `Columna Fecha_vencimiento: "${expires_at}" no es una fecha válida (formato: YYYY-MM-DD)`,
            )
          if (dose && parseQuantityText(dose) === null)
            rowErrors.push(`Columna Dosis: "${dose}" debe ser un número con máximo 3 decimales`)
          if (resultadoRaw && !Object.values(RESULTADO_TO_API).includes(result))
            rowErrors.push(
              `Columna Resultado: "${resultadoRaw}" no reconocido — esperado: exitoso, reaccion, pendiente`,
            )
          if (treatment_cost && Number.isNaN(Number(treatment_cost.replace(',', '.'))))
            rowErrors.push(`Columna Costo: "${treatment_cost}" no es un número`)

          const dupKey = `${animal_code}|${vaccine_name}|${applied_at}`
          if (animal_code && vaccine_name && applied_at) {
            const firstLine = seenInFile.get(dupKey)
            if (firstLine) {
              rowErrors.push(`Fila duplicada de la línea ${firstLine} en el mismo archivo`)
            } else {
              seenInFile.set(dupKey, row._line)
            }
          }

          if (rowErrors.length > 0) {
            invalid.push({ ...row, _error: rowErrors.join('; ') })
          } else {
            valid.push(row)
          }
        })
      }

      setParsed({ filename: file.name, valid, invalid, errors })
      setStage('preview')
    })
  }

  // Empty optional fields must not reach the backend as `""`: a blank string
  // fails DecimalField/ChoiceField validation, where an absent key just falls
  // back to the model default (`unit=''`, `result='pendiente'`).
  const toPayload = (r: ParsedVacRow): VacunaImportRow => {
    const row: VacunaImportRow = {
      animal_code: r.animal_code,
      vaccine_name: r.vaccine_name,
      applied_at: r.applied_at,
      expires_at: r.expires_at,
    }
    row.next_dose_applied = r.next_dose_applied === true
    if (r.dose) row.dose = toQtyString(parseQuantityText(r.dose) ?? 0)
    if (r.unit) row.unit = r.unit
    if (r.result) row.result = r.result
    if (r.treatment_cost) row.treatment_cost = r.treatment_cost
    return row
  }

  const handleImport = async () => {
    if (!parsed || parsed.valid.length === 0) return
    setImporting(true)
    try {
      const result = await onImport(parsed.valid.map(toPayload))
      if (result.status === 'VALIDATION_FAILED') {
        setBackendErrors({
          error_count: result.error_count,
          error_rows: result.error_rows,
          errors: result.errors,
        })
      }
    } finally {
      setImporting(false)
    }
  }

  const downloadErrorCSV = () => {
    if (!backendErrors) return
    const rows: string[] = ['Fila,Campo,Razón']
    backendErrors.errors.forEach((e) => {
      Object.entries(e.fields).forEach(([field, msgs]) => {
        rows.push(`${e.row},"${field}","${msgs.join('; ').replace(/"/g, '""')}"`)
      })
    })
    vacTriggerDownload(
      `salud-animal-errores-${new Date().toISOString().slice(0, 10)}.csv`,
      rows.join('\n'),
    )
  }

  return (
    <div
      className="bg-white rounded-2xl shadow-xl w-full max-w-4xl max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden animate-tc-fade-up"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-start justify-between gap-3 px-4 pt-5 pb-3 md:px-6 shrink-0">
        <div className="flex items-start gap-3.5">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary">
            <Icon name="arrow-down" size={20} />
          </span>
          <div className="flex flex-col gap-0.5">
            <h2 className="text-lg font-bold text-foreground tracking-tight">
              Importar historiales sanitarios desde CSV o Excel o Excel
            </h2>
            <p className="text-sm text-muted-foreground">
              Columnas requeridas: Animal, Vacuna, Fecha_aplicacion, Fecha_vencimiento · opcionales:
              Dosis, Unidad, Resultado, Costo. No descuenta insumos: es historial, no una vacunación
              nueva.{' '}
              <TextAction
                icon={<Icon name="download" size={14} />}
                onClick={() => vacTriggerDownload('plantilla_historiales_sanitarios.csv', template)}
              >
                Descargar plantilla
              </TextAction>
            </p>
          </div>
        </div>
        <IconButton aria-label="Cerrar" onClick={onCancel}>
          <Icon name="x" size={18} />
        </IconButton>
      </div>
      <div className="px-4 md:px-6 pt-2 pb-0 shrink-0">
        <button
          type="button"
          onClick={() => setSpecsOpen((v) => !v)}
          className="cursor-pointer text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors duration-[120ms] flex items-center gap-1.5"
        >
          <span
            className={cn(
              'transition-transform duration-200 inline-block',
              specsOpen && 'rotate-90',
            )}
          >
            ▶
          </span>
          Ver especificaciones de columnas
        </button>
        <div
          className={cn(
            'grid transition-[grid-template-rows] duration-200 ease-in-out',
            specsOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
          )}
        >
          <div className="overflow-hidden">
            <div className="mt-2 mb-1 border border-border rounded-lg overflow-hidden overflow-x-auto text-xs">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-background border-b border-border text-muted-foreground">
                    <th className="text-left px-3 py-2 font-semibold whitespace-nowrap">
                      Columna <span className="text-destructive-600 font-bold">*</span> oblig.
                    </th>
                    <th className="text-left px-3 py-2 font-semibold whitespace-nowrap">
                      Descripción · Ejemplo
                    </th>
                    <th className="text-left px-3 py-2 font-semibold whitespace-nowrap">
                      Regla / Restricción
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      {
                        col: 'Animal *',
                        desc: 'Código del animal ya registrado',
                        ex: 'BOV-001',
                        note: 'Debe existir en Animales',
                      },
                      {
                        col: 'Vacuna *',
                        desc: 'Nombre de la vacuna o tratamiento',
                        ex: 'Aftosa',
                        note: null,
                      },
                      {
                        col: 'Fecha_aplicacion *',
                        desc: 'Fecha en que se aplicó',
                        ex: '2025-03-14',
                        note: 'Solo YYYY-MM-DD',
                      },
                      {
                        col: 'Fecha_vencimiento *',
                        desc: 'Fecha de vencimiento o próxima dosis',
                        ex: '2026-03-14',
                        note: 'Solo YYYY-MM-DD',
                      },
                      {
                        col: 'Proxima_aplicada',
                        desc: 'La próxima dosis ya se aplicó',
                        ex: 'No',
                        note: 'Sí o No. Vacío = No',
                      },
                      {
                        col: 'Dosis',
                        desc: 'Cantidad aplicada',
                        ex: '2',
                        note: 'Solo números, máximo 3 decimales con coma o punto',
                      },
                      { col: 'Unidad', desc: 'Unidad de la dosis', ex: 'ml', note: null },
                      {
                        col: 'Resultado',
                        desc: 'Resultado del tratamiento',
                        ex: 'exitoso',
                        note: 'Uno de: exitoso, reaccion, pendiente. Vacío = pendiente',
                      },
                      {
                        col: 'Costo',
                        desc: 'Costo del tratamiento en COP',
                        ex: '25000',
                        note: 'Solo números, sin $ ni puntos',
                      },
                    ] as const
                  ).map(({ col, desc, ex, note }, i) => (
                    <tr
                      key={col}
                      className={cn(
                        'border-b border-border last:border-0',
                        i % 2 === 0 ? 'bg-background' : 'bg-muted/40',
                      )}
                    >
                      <td className="px-3 py-2 font-semibold text-foreground whitespace-nowrap">
                        {col}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {desc} · ej: <span className="font-mono text-foreground">{ex}</span>
                      </td>
                      <td className="px-3 py-2">
                        {note ? (
                          <span className="text-amber-600 font-medium">{note}</span>
                        ) : (
                          <span className="text-muted-foreground/50 italic">Sin restricciones</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
      <div className="px-4 md:px-6 py-4 overflow-y-auto flex-1">
        {stage === 'drop' && (
          <div
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault()
              setDrag(true)
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDrag(false)
              const f = e.dataTransfer.files?.[0]
              if (f) handleFile(f)
            }}
            className={cn(
              'border-[1.5px] border-dashed rounded-xl py-10 px-5 text-center cursor-pointer',
              'transition-[border-color,background-color] duration-[120ms]',
              drag
                ? 'border-primary bg-primary-50'
                : 'border-border bg-muted hover:border-primary hover:bg-primary-50',
            )}
          >
            <Icon name="arrow-down" size={28} className="mx-auto mb-2 text-muted-foreground" />
            <p className="font-semibold text-sm mb-0.5">Arrastra tu CSV o Excel aquí</p>
            <p className="text-xs text-muted-foreground">
              o <span className="text-accent font-semibold">selecciona un archivo</span> desde tu
              equipo
            </p>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) handleFile(f)
              }}
            />
          </div>
        )}

        {stage === 'preview' && parsed && (
          <>
            {backendErrors ? (
              <>
                <div className="bg-destructive-50 border border-destructive-200 rounded-md px-3.5 py-3 mb-3.5">
                  <p className="text-sm font-semibold text-destructive-700 mb-0.5">
                    <span className="inline-flex items-center gap-1.5">
                      <Icon name="circle-x" size={14} />
                      El archivo contiene {backendErrors.error_count}{' '}
                      {backendErrors.error_count === 1 ? 'error' : 'errores'}
                    </span>
                  </p>
                  <p className="text-xs text-destructive-600">
                    Filas afectadas:{' '}
                    <span className="font-mono">{backendErrors.error_rows.join(', ')}</span>
                  </p>
                </div>
                <p className="text-xs font-semibold text-foreground mb-2">Errores encontrados:</p>
                <div className="border border-border rounded-lg overflow-hidden overflow-x-auto max-h-64">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-background border-b border-border">
                        <th className="text-left px-2.5 py-2 text-muted-foreground font-semibold whitespace-nowrap">
                          Fila
                        </th>
                        <th className="text-left px-2.5 py-2 text-muted-foreground font-semibold whitespace-nowrap">
                          Campo
                        </th>
                        <th className="text-left px-2.5 py-2 text-muted-foreground font-semibold">
                          Razón del error
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {backendErrors.errors.flatMap((e, ei) =>
                        Object.entries(e.fields).map(([field, msgs]) => (
                          <tr
                            key={`${ei}-${field}`}
                            className="border-b border-border last:border-0 bg-destructive-50"
                          >
                            <td className="px-2.5 py-1.5 tabular-nums text-destructive-700 font-semibold">
                              {e.row}
                            </td>
                            <td className="px-2.5 py-1.5 font-mono text-destructive-700">
                              {field}
                            </td>
                            <td className="px-2.5 py-1.5 text-destructive-900">
                              {msgs.join('; ')}
                            </td>
                          </tr>
                        )),
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="mt-3">
                  <TextAction icon={<Icon name="download" size={14} />} onClick={downloadErrorCSV}>
                    Descargar errores en CSV
                  </TextAction>
                </div>
              </>
            ) : (
              <>
                <div className="bg-accent-50 border border-accent-100 rounded-md px-3.5 py-3 text-xs text-muted-foreground mb-3.5">
                  Archivo: <strong className="text-foreground">{parsed.filename}</strong> ·{' '}
                  <strong className="text-foreground">{parsed.valid.length}</strong> filas listas ·{' '}
                  <strong className="text-foreground">{parsed.invalid.length}</strong> con errores
                  {parsed.errors.map((e, i) => (
                    <div key={i} className="mt-1 text-destructive-900 flex items-center gap-1">
                      <Icon name="alert-triangle" size={12} />
                      {e}
                    </div>
                  ))}
                </div>
                {(parsed.valid.length > 0 || parsed.invalid.length > 0) && (
                  <div className="border border-border rounded-lg overflow-hidden overflow-x-auto max-h-72 overflow-y-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-background border-b border-border">
                          <th className="text-left px-2.5 py-2 text-muted-foreground font-semibold">
                            #
                          </th>
                          <th className="text-left px-2.5 py-2 text-muted-foreground font-semibold">
                            Estado
                          </th>
                          {VAC_CSV_COLS.map((h) => (
                            <th
                              key={h}
                              className="text-left px-2.5 py-2 text-muted-foreground font-semibold whitespace-nowrap"
                            >
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {[...parsed.valid, ...parsed.invalid]
                          .sort((a, b) => a._line - b._line)
                          .map((r) => (
                            <tr
                              key={r._line}
                              className={cn(
                                'border-b border-border last:border-0',
                                r._error && 'bg-destructive-100 text-destructive-900',
                              )}
                            >
                              <td className="px-2.5 py-1.5 tabular-nums">{r._line}</td>
                              <td className="px-2.5 py-1.5 max-w-xs">
                                {r._error ? (
                                  <div>
                                    <span className="inline-flex items-center gap-1 text-destructive-700 font-semibold">
                                      <Icon name="x" size={12} />
                                      Error
                                    </span>
                                    <p className="text-destructive-600 text-[11px] leading-snug mt-0.5 break-words">
                                      {r._error}
                                    </p>
                                  </div>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-green-700 font-semibold">
                                    <Icon name="check" size={12} />
                                    OK
                                  </span>
                                )}
                              </td>
                              <td className="px-2.5 py-1.5">{r.animal_code}</td>
                              <td className="px-2.5 py-1.5">{r.vaccine_name}</td>
                              <td className="px-2.5 py-1.5">{r.applied_at}</td>
                              <td className="px-2.5 py-1.5">{r.expires_at}</td>
                              <td className="px-2.5 py-1.5">{r.dose}</td>
                              <td className="px-2.5 py-1.5">{r.unit}</td>
                              <td className="px-2.5 py-1.5">{r.result}</td>
                              <td className="px-2.5 py-1.5">{r.treatment_cost}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
      <div className="flex justify-end gap-2 px-4 py-4 md:px-6 border-t border-border shrink-0 max-md:[&>button]:flex-1">
        <Button variant="secondary" iconLeft={<Icon name="x" size={16} />} onClick={onCancel}>
          Cancelar
        </Button>
        {stage === 'preview' && parsed && parsed.valid.length > 0 && !backendErrors && (
          <Button
            variant="primary"
            iconLeft={<Icon name="arrow-down" size={16} />}
            disabled={importing}
            onClick={handleImport}
          >
            {importing
              ? 'Importando…'
              : `Importar ${parsed.valid.length} ${parsed.valid.length === 1 ? 'registro' : 'registros'}`}
          </Button>
        )}
      </div>
    </div>
  )
}

// ── SaludContent ──────────────────────────────────────────────────────────
function SaludContent() {
  const { isAdmin, canWrite, canDelete, canImport, canExport } = useRole()
  const { csvImport: canImportCsv, csvExport: canExportCsv } = useModuleAccess()
  const currentUserId = getCurrentUserUuid()
  const { isBlocked, isReadOnly } = useTrialGuard()
  const [blockModal, setBlockModal] = useState(false)
  const [pastDueModal, setPastDueModal] = useState(false)
  const guard = (action: () => void) => {
    if (isBlocked) {
      setBlockModal(true)
      return
    }
    if (isReadOnly) {
      setPastDueModal(true)
      return
    }
    action()
  }
  const {
    vacunas: data,
    vets,
    loading,
    error: fetchError,
    refetch,
    create,
    update,
    remove,
  } = useSaludAnimal()

  const { animals: animalesRaw, load: loadAnimales, loading: animalesLoading } = useAnimales()
  useEffect(() => {
    loadAnimales('')
  }, [loadAnimales])
  const { insumos, adjust: adjustSupply } = useInsumos()
  const animales: AnimalSimple[] = animalesRaw.map((a) => ({
    _uuid: a._uuid,
    id: a.id,
    nombre: a.nombre,
    especie: a.tipo,
    raza: a.raza,
    estado: a.salud,
  }))

  const [tab, setTab] = useState<Tab>('alertas')
  const [calSyncKey, setCalSyncKey] = useState(0)
  const [modal, setModal] = useState<ModalState | null>(null)
  const [detailAnimal, setDetailAnimal] = useState<AnimalSimple | null>(null)
  const [toast, setToast] = useState<{
    text: string
    kind: 'ok' | 'error'
  } | null>(null)

  if (loading)
    return <div className="p-6 text-sm text-muted-foreground">Cargando salud animal…</div>
  if (fetchError) return <ErrorScreen message={fetchError} onRetry={refetch} />

  function showToast(text: string, kind: 'ok' | 'error' = 'ok') {
    setToast({ text, kind })
    setTimeout(() => setToast(null), 3000)
  }

  const alertBadge =
    data.filter((r) => isNextDoseExpired(r)).length +
    data.filter((r) => isNextDoseDueWithin(r, 30)).length

  return (
    <div className="p-4 md:p-6 lg:p-8 space-y-6">
      <PageHeader
        title="Salud Animal"
        subtitle="Gestiona vacunaciones y seguimiento sanitario por animal."
        actions={
          <>
            <ScopeBadge className="self-center" />
            {canWrite && (
              <Button
                variant="accent"
                iconLeft={<Icon name="syringe" size={16} />}
                className="max-md:hidden"
                onClick={() => guard(() => setModal({ kind: 'new' }))}
              >
                Registrar vacuna
              </Button>
            )}
          </>
        }
      />

      <KpiStrip historial={data} />

      <div className="flex flex-col gap-4">
        <Segmented
          value={tab}
          onValueChange={(nv) => setTab(nv as Tab)}
          ariaLabel="Secciones de salud animal"
          className="w-full md:w-fit"
        >
          <Segment value="alertas">
            <Icon name="triangle-alert" size={15} />
            Alertas
            {alertBadge > 0 && (
              <span className="ml-1 px-1.5 py-px rounded-full text-[10px] font-bold bg-destructive-700 text-white leading-none">
                {alertBadge}
              </span>
            )}
          </Segment>
          <Segment value="por-animal">
            <Icon name="beef" size={15} />
            Por animal
          </Segment>
          <Segment value="historial">
            <Icon name="history" size={15} />
            Historial
          </Segment>
        </Segmented>

        <div key={tab} className="animate-tc-fade-up">
          {tab === 'alertas' && (
            <AlertasTab
              historial={data}
              animals={animales}
              onDetail={(a) => setDetailAnimal(a)}
              onNew={(animalId) => guard(() => setModal({ kind: 'new', animalId }))}
              onEdit={(row) => guard(() => setModal({ kind: 'edit', row }))}
              canWrite={canWrite}
              syncKey={calSyncKey}
            />
          )}
          {tab === 'historial' && (
            <HistorialTab
              historial={data}
              animals={animales}
              vets={vets}
              onNew={(animalId) => guard(() => setModal({ kind: 'new', animalId }))}
              onEdit={(row) => guard(() => setModal({ kind: 'edit', row }))}
              onDelete={(row) => guard(() => setModal({ kind: 'delete', row }))}
              onImportCsv={() => guard(() => setModal({ kind: 'import' }))}
              canWrite={canWrite}
              canDelete={canDelete}
              canImportCsv={canImport && canImportCsv}
              canExportCsv={canExportCsv}
              canExport={canExport}
              isBlocked={isBlocked}
              isReadOnly={isReadOnly}
              onBlocked={() => setBlockModal(true)}
              onPastDue={() => setPastDueModal(true)}
              onToast={showToast}
            />
          )}
          {tab === 'por-animal' && (
            <PorAnimalTab
              historial={data}
              animals={animales}
              animalesLoading={animalesLoading}
              onNew={(animalId) => guard(() => setModal({ kind: 'new', animalId }))}
              canWrite={canWrite}
              onDetail={(a) => setDetailAnimal(a)}
            />
          )}
        </div>
      </div>
      {/* end sticky section */}

      {/* Modals */}
      {modal &&
        modal.kind === 'import' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 md:p-6 bg-primary-900/40"
            onClick={() => setModal(null)}
          >
            <ImportVacunasCSVModal
              animalCodes={animales.map((a) => a.id)}
              onCancel={() => setModal(null)}
              onImport={async (rows) => {
                try {
                  const result = await importVacunas(rows)
                  if (result.status === 'VALIDATION_FAILED') return result
                  setModal(null)
                  // The record has to reach Dexie before it shows anywhere:
                  // Salud Animal reads from the local table, not from this
                  // response, and the periodic sync could be up to 60s away.
                  await syncAfterImport()
                  await refetch()
                  showToast(
                    `${result.created} ${result.created === 1 ? 'registro importado' : 'registros importados'}`,
                  )
                  logCsvImport('salud', result)
                  return result
                } catch (e) {
                  showToast(e instanceof Error ? e.message : 'Error al importar', 'error')
                  // Not VALIDATION_FAILED: the modal stays open on its preview
                  // stage (nothing was created) instead of showing a bogus
                  // "0 errors" panel, and the toast already said what failed.
                  return { status: 'SUCCESS' as const, created: 0, message: '' }
                }
              }}
            />
          </div>,
          document.body,
        )}

      {modal &&
        modal.kind !== 'import' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center md:p-6 bg-primary-900/40"
            onClick={() => setModal(null)}
          >
            <div
              className="bg-white md:rounded-2xl shadow-xl w-full md:max-w-[560px] h-full md:h-auto md:max-h-[calc(100vh-48px)] flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {(modal.kind === 'new' || modal.kind === 'edit') && (
                <VacunaForm
                  initial={modal.kind === 'edit' ? modal.row : undefined}
                  defaultAnimalId={modal.kind === 'new' ? modal.animalId : undefined}
                  records={data}
                  animals={animales}
                  vets={vets}
                  isAdmin={isAdmin}
                  currentUserId={currentUserId}
                  insumos={insumos}
                  onCancel={() => setModal(null)}
                  onSave={async (r) => {
                    if (modal.kind === 'new') {
                      let result: Awaited<ReturnType<typeof create>>
                      try {
                        result = await create(r)
                      } catch (e) {
                        showToast(e instanceof Error ? e.message : String(e), 'error')
                        return
                      }
                      // From here the record exists, on the server or in the
                      // outbox: the modal closes whatever the dose discount does,
                      // or saving again would register the vaccination twice.
                      setCalSyncKey((k) => k + 1)
                      // The POST already discounted `supply_used` by `quantity_used`
                      // and left the stock movement: calling decrease-stock here
                      // discounted it a second time.
                      const decreased = supplyDecreasedOf(result.success ? result.data : null)
                      // A different discount, on purpose: the `Vacuna` insumo named
                      // like the vaccine, by the applied dose. The backend only moves
                      // `supply_used` (a Medicamento) by `quantity_used`, on the REST
                      // create and on the /sync/ push alike, and never touches this
                      // one, so it stays here. `adjustSupply` sends it to
                      // decrease-stock online and, without connection, queues it in
                      // the outbox as a relative adjustment that travels with the
                      // record on the next push.
                      const doseDiscount = vaccineDoseDiscount(r, insumos)
                      let doseError: string | null = null
                      if (doseDiscount) {
                        try {
                          await adjustSupply(
                            doseDiscount.uuid,
                            'salida',
                            doseDiscount.cantidad,
                            '',
                            StockReason.VACUNA_REGISTRADA,
                          )
                        } catch (e) {
                          doseError = e instanceof Error ? e.message : String(e)
                        }
                      }
                      setModal(null)
                      const animalName = animalById(r.animalId, animales).nombre
                      if (doseError) {
                        showToast(
                          `Vacunación de ${animalName} registrada, pero la dosis no se descontó de ${r.vacuna} (${doseError}). Ajusta el stock en Insumos.`,
                          'error',
                        )
                      } else if (result.offline) {
                        showToast(
                          `Vacunación de ${animalName} guardada sin conexión. Se enviará al reconectar.`,
                        )
                      } else {
                        showToast(vaccineCreatedMessage(animalName, decreased, insumos))
                      }
                    } else {
                      try {
                        await update(r, isAdmin)
                        setModal(null)
                        showToast('Registro actualizado')
                      } catch (e) {
                        showToast(e instanceof Error ? e.message : String(e), 'error')
                      }
                    }
                  }}
                />
              )}
              {modal.kind === 'delete' && (
                <>
                  <div className="flex items-start justify-between gap-3 px-4 pt-5 pb-3 md:px-6 shrink-0">
                    <div className="flex items-center gap-3.5">
                      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-destructive-100 text-destructive-900">
                        <Icon name="trash-2" size={20} />
                      </span>
                      <div className="flex flex-col gap-0.5">
                        <h2 className="text-lg font-bold text-foreground tracking-tight">
                          ¿Eliminar este registro?
                        </h2>
                        <p className="text-sm text-muted-foreground">
                          Esta acción no se puede deshacer.
                        </p>
                      </div>
                    </div>
                    <IconButton aria-label="Cerrar" onClick={() => setModal(null)}>
                      <Icon name="x" size={18} />
                    </IconButton>
                  </div>
                  <div className="px-4 py-3 md:px-6 flex-1">
                    <div className="p-4 bg-background rounded-xl border border-border">
                      <p className="text-sm font-semibold">{modal.row.vacuna}</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {animalById(modal.row.animalId, animales).nombre} · {modal.row.animalId} ·
                        aplicada {fmtDateTime(modal.row.aplicada)}
                      </p>
                    </div>
                  </div>
                  <div className="flex justify-end gap-2 px-4 py-4 md:px-6 border-t border-border shrink-0 max-md:[&>button]:flex-1">
                    <Button
                      variant="secondary"
                      iconLeft={<Icon name="x" size={16} />}
                      onClick={() => setModal(null)}
                    >
                      Cancelar
                    </Button>
                    <Button
                      variant="danger"
                      iconLeft={<Icon name="trash-2" size={15} />}
                      onClick={async () => {
                        try {
                          await remove(modal.row._uuid)
                          setModal(null)
                          showToast('Registro eliminado')
                        } catch (e) {
                          showToast(e instanceof Error ? e.message : String(e), 'error')
                        }
                      }}
                    >
                      Eliminar
                    </Button>
                  </div>
                </>
              )}
            </div>
          </div>,
          document.body,
        )}

      {blockModal && <TrialBlockModal onClose={() => setBlockModal(false)} />}
      {pastDueModal && <PastDueModal onClose={() => setPastDueModal(false)} />}

      {/* ── Detail modal ──────────────────────────────────────────────── */}
      {detailAnimal &&
        (() => {
          const fullAnimal = animalesRaw.find((a) => a._uuid === detailAnimal._uuid)
          if (!fullAnimal) return null
          return (
            <AnimalDetailModal
              animal={fullAnimal}
              isOpen={!!detailAnimal}
              onClose={() => setDetailAnimal(null)}
              actions={
                canWrite ? (
                  <Button
                    variant="primary"
                    size="md"
                    iconLeft={<Icon name="plus" size={14} />}
                    onClick={() => {
                      setDetailAnimal(null)
                      guard(() => setModal({ kind: 'new', animalId: detailAnimal._uuid }))
                    }}
                  >
                    Registrar vacuna
                  </Button>
                ) : undefined
              }
            />
          )
        })()}

      {canWrite && (
        <Button
          variant="accent"
          size="fab"
          iconLeft={<Icon name="syringe" size={20} />}
          className="fixed bottom-[102px] right-4 z-20 md:hidden"
          onClick={() => guard(() => setModal({ kind: 'new' }))}
        >
          Registrar vacuna
        </Button>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed right-6 top-6 z-[200] pointer-events-none">
          <div
            className={cn(
              'flex items-center gap-2.5 px-4 py-3 rounded-md shadow-lg text-sm text-white',
              toast.kind === 'error' ? 'bg-destructive-900' : 'bg-primary-800',
            )}
          >
            <Icon name={toast.kind === 'error' ? 'triangle-alert' : 'check'} size={16} />
            {toast.text}
          </div>
        </div>
      )}
    </div>
  )
}

// ── Export ────────────────────────────────────────────────────────────────
export function SaludAnimalPage() {
  return (
    <AppLayout activeNav="salud">
      <SaludContent />
    </AppLayout>
  )
}
