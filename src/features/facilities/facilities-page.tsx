import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import { DeleteConfirmModal } from '@/components/molecules/delete-confirm-modal'
import { PageSkeleton } from '@/components/ui/skeleton'
import { Notice } from '@/components/molecules/notice'
import { countFacilityRecords, type FacilityRecordCount } from '@/lib/facilityLock'
import { Building2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { AppLayout } from '@/components/layout/AppLayout'
import { EmptyState } from '@/components/molecules/empty-state'
import { ModalFrame } from '@/components/molecules/modal-frame'
import { PageHeader } from '@/components/molecules/page-header'
import { SearchField } from '@/components/molecules/search-field'
import { FilterButton } from '@/components/shared/SortableTh'
import { SortControl } from '@/components/shared/SortControl'
import { ClearFiltersButton } from '@/components/molecules/module-actions'
import { col, type ColumnDef, useTableControls } from '@/components/shared/useTableControls'
import { todayInBogota } from '@/lib/dates'
import { Chip, ChipGroup } from '@/components/ui/chip'
import { toneChip, type Tone } from '@/components/molecules/tones'
import { SummaryCards } from '@/components/molecules/summary-cards'
import { KpiCard, KpiDistribution, KpiEmpty } from '@/components/molecules/kpi-card'
import { ChartTooltip } from '@/components/molecules/chart-tooltip'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { PlanLimitModal } from '@/components/shared/PlanLimitModal'
import { TrialBlockModal } from '@/components/shared/TrialBlockModal'
import { PastDueModal } from '@/components/shared/PastDueModal'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CancelButton, SaveButton } from '@/components/ui/action-buttons'
import { Icon } from '@/components/ui/icon'
import { Switch } from '@/components/ui/switch'
import { useFacilities } from '@/hooks/useFacilities'
import { useActiveFacility } from '@/context/facility-context'
import { useRole } from '@/hooks/useRole'
import { useTenantStatus } from '@/hooks/useTenantStatus'
import { useTour } from '@/hooks/useTour'
import {
  clearPrerequisiteTour,
  getPrerequisiteTour,
  startPrerequisiteTour,
  updatePrerequisiteTour,
} from '@/lib/prerequisiteTour'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { resolvePlanLimit } from '@/lib/plan'
import { TENANT_STATUS_CHANGED } from '@/lib/operation'
import { cn } from '@/lib/utils'
import { FacilityAccessModal } from '@/features/facilities/facility-access-modal'
import { FacilityDetailModal } from '@/features/facilities/facility-detail-modal'
import { FacilityEditModal, FacilityFields } from '@/features/facilities/facility-edit-modal'
import { FacilityUsers } from '@/features/facilities/facility-users'
import { useFacilityPermissions } from '@/hooks/useFacilityPermissions'
import { useUsuarios } from '@/hooks/useUsuarios'
import {
  FacilityLocationCards,
  LocationMoveModal,
  LocationDetailModal,
  LocationEditModal,
} from '@/features/facilities/facility-locations'
import { useLocations, type Location } from '@/hooks/useLocations'
import { FacilityLimitError } from '@/features/facilities/facilitiesService'
import { FACILITY_TYPES, FACILITY_TYPE_LABEL } from '@/features/facilities/types'
import type { Facility, FacilityDraft, FacilityType } from '@/features/facilities/types'
import { useToast } from '@/hooks/useToast'
import { useModalHistory } from '@/hooks/useModalHistory'

type ModalState =
  | { kind: 'new' }
  | { kind: 'detail'; row: Facility }
  | { kind: 'edit'; row: Facility }
  | { kind: 'delete'; row: Facility }

const EMPTY_DRAFT: FacilityDraft = { name: '', type: 'farm', address: '', is_active: true }

const TYPE_ICON: Record<FacilityType, string> = {
  farm: 'tractor',
  room: 'warehouse',
  pen: 'fence',
  other: 'shapes',
}

const TYPE_BAR: Record<FacilityType, string> = {
  farm: 'bg-cat-1',
  room: 'bg-cat-2',
  pen: 'bg-cat-3',
  other: 'bg-cat-4',
}

const TYPE_TONE: Record<FacilityType, Tone> = {
  farm: 'success',
  room: 'info',
  pen: 'accent',
  other: 'neutral',
}

function FacilityForm({
  title,
  sub,
  initial,
  onCancel,
  onSave,
}: {
  title: string
  sub: string
  initial?: Facility
  onCancel: () => void
  onSave: (draft: FacilityDraft) => Promise<void>
}) {
  const start: FacilityDraft = initial
    ? {
        name: initial.name,
        type: initial.type,
        address: initial.address,
        is_active: initial.is_active,
      }
    : EMPTY_DRAFT
  const [draft, setDraft] = useState<FacilityDraft>(start)
  const [saving, setSaving] = useState(false)
  // Every field is required, on edit too: a facility saved without an address
  // has to get one before it can be saved again. Type and state always hold a value.
  const complete = draft.name.trim().length > 0 && draft.address.trim().length > 0
  const changed =
    !initial ||
    draft.name.trim() !== start.name ||
    draft.address.trim() !== start.address.trim() ||
    draft.type !== start.type ||
    draft.is_active !== start.is_active
  const valid = complete && changed

  const set = <K extends keyof FacilityDraft>(key: K, value: FacilityDraft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }))

  return (
    <ModalFrame
      icon={<Building2 size={18} strokeWidth={1.75} aria-hidden />}
      title={title}
      subtitle={sub}
      onClose={onCancel}
      footer={
        <>
          <CancelButton onClick={onCancel} />
          <SaveButton
            disabled={!valid}
            loading={saving}
            onClick={async () => {
              if (!valid) return
              setSaving(true)
              try {
                await onSave({ ...draft, name: draft.name.trim(), address: draft.address.trim() })
              } finally {
                setSaving(false)
              }
            }}
          />
        </>
      }
    >
      <FacilityFields draft={draft} onChange={set} />
    </ModalFrame>
  )
}

/**
 * What deleting a facility does to the records in it: they stay, paused (no edit,
 * no delete), and lose their facility in every module.
 */
function DeleteImpact({ facilityId }: { facilityId: string }) {
  const [counts, setCounts] = useState<FacilityRecordCount[] | null>(null)
  useEffect(() => {
    let alive = true
    countFacilityRecords(facilityId)
      .then((c) => alive && setCounts(c))
      .catch(() => alive && setCounts([]))
    return () => {
      alive = false
    }
  }, [facilityId])
  if (!counts || counts.length === 0) return null
  return (
    <Notice tone="warning" icon={<Icon name="circle-pause" size={16} className="shrink-0" />}>
      <span className="flex flex-col gap-1.5">
        <span>
          Los registros de esta sede quedan en pausa: no se podrán editar ni eliminar, y se quitará
          su relación con la sede en cada módulo.
        </span>
        <span className="flex flex-wrap gap-1.5">
          {counts.map((c) => (
            <Badge key={c.label} tone="warning" dot={false}>
              {c.label}: {c.count}
            </Badge>
          ))}
        </span>
      </span>
    </Notice>
  )
}

function FacilitiesContent() {
  const { isAdmin } = useRole()
  const { isBlocked, isReadOnly } = useTrialGuard()
  const tenantStatus = useTenantStatus()
  const {
    facilities,
    loading,
    error: fetchError,
    refetch,
    create,
    update,
    remove,
  } = useFacilities()
  const { facilityId } = useActiveFacility()
  const scopedFacilities = useMemo(
    () => (facilityId ? facilities.filter((f) => f.id === facilityId) : facilities),
    [facilities, facilityId],
  )

  // `limits.facilities` of /billing/status/ says whether the plan is at its cap
  // and which plan is next, so the upgrade modal opens before the request
  // instead of only after the 400 `plan_limit_reached`. A status saved before
  // the backend sent it falls back to the plan table and the rows on screen.
  // Offline, or with facilities still waiting to sync, the served count is out
  // of date: the cap is checked against the last known limit and the facilities
  // on this device.
  const facilityLimit = resolvePlanLimit(
    tenantStatus,
    'facilities',
    facilities.length,
    !navigator.onLine || facilities.some((f) => f._dirty),
  )
  const atFacilityLimit = facilityLimit?.reached === true
  const seatLimit = facilityLimit?.limit ?? null
  const facilitiesUsed = facilityLimit?.used ?? facilities.length
  const activeCount = scopedFacilities.filter((f) => f.is_active).length

  const [query, setQuery] = useState('')
  const [modal, setModal, finishModal] = useModalHistory<ModalState>()
  // `undefined`: closed; otherwise the facility to open it on (`''` picks the first).
  const [accessFor, setAccessFor] = useState<string | undefined>(undefined)
  // The place whose info modal is open, and what is open on top of it.
  const [place, setPlace] = useState<{
    facility: Facility
    location: Location
    step: 'info' | 'edit' | 'delete' | 'move'
  } | null>(null)
  const {
    all: allLocations,
    loading: locationsLoading,
    rename: renameLocation,
    move: moveLocation,
    remove: removeLocation,
  } = useLocations()
  const scopedLocations = useMemo(
    () => (facilityId ? allLocations.filter((l) => l.facility === facilityId) : allLocations),
    [allLocations, facilityId],
  )
  const { usuarios } = useUsuarios()
  const { permissions } = useFacilityPermissions()
  // Admins enter every facility by role; the rest only where they hold an access.
  const usersOf = (facilityId: string) => {
    const granted = new Set(permissions.filter((p) => p.facility === facilityId).map((p) => p.user))
    return usuarios
      .filter((u) => u.rol === 'Administrador' || granted.has(u._uuid))
      .sort((a, b) => Number(b.rol === 'Administrador') - Number(a.rol === 'Administrador'))
  }
  const [blockModal, setBlockModal] = useState(false)
  // `undefined`: closed. Otherwise the plan to upgrade to, `null` when there is none.
  const [planLimit, setPlanLimit] = useState<{ nextPlan: string | null } | undefined>(undefined)
  const [pastDueModal, setPastDueModal] = useState(false)
  const showToast = useToast()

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

  // The plan cap only applies on create, so the error opens the upgrade modal
  // with the `next_plan` the backend sends; everything else is a toast.
  const reportError = (e: unknown) => {
    if (e instanceof FacilityLimitError) {
      finishModal()
      setPlanLimit({ nextPlan: e.nextPlan })
      window.dispatchEvent(new Event(TENANT_STATUS_CHANGED))
      return
    }
    showToast(e instanceof Error ? e.message : String(e), 'error')
  }

  // `/sedes?nueva=1` is the direct way in from the "create your first facility"
  // dialog and the onboarding: it opens the creation form once, then clears itself.
  const navigate = useNavigate()
  const location = useLocation()
  const [returnToPanel, setReturnToPanel] = useState(false)
  const [searchParams, setSearchParams] = useSearchParams()
  const wantsNew = searchParams.get('nueva') === '1'
  const wantsTour = searchParams.get('tour') === 'nueva'
  const { startSpotlight, stopTour } = useTour()
  // `/sedes?accesos=<facility id | 1>` opens the access modal (old links to
  // /sedes/permisos and the access notifications land here).
  const wantsAccess = searchParams.get('accesos')
  useEffect(() => {
    if (wantsAccess === null || loading) return
    setSearchParams({}, { replace: true })
    if (isAdmin) setAccessFor(wantsAccess === '1' ? '' : wantsAccess)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsAccess, loading, isAdmin])
  useEffect(() => {
    if (!wantsNew || loading) return
    if ((location.state as { fromOnboarding?: boolean } | null)?.fromOnboarding) {
      setReturnToPanel(true)
    }
    setSearchParams({}, { replace: true })
    if (!isAdmin) return
    guard(() =>
      atFacilityLimit
        ? setPlanLimit({ nextPlan: facilityLimit?.next_plan ?? null })
        : setModal({ kind: 'new' }),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsNew, loading, isAdmin])

  useEffect(() => {
    if (wantsTour) {
      setSearchParams({}, { replace: true })
      if (!getPrerequisiteTour()) {
        startPrerequisiteTour({ needLocation: true, needVet: false })
      }
    }
    if (loading || locationsLoading || !isAdmin) return
    const flow = getPrerequisiteTour()
    if (!flow?.needLocation) return

    if (allLocations.length > 0) {
      stopTour?.()
      if (flow.needVet) {
        updatePrerequisiteTour({ needLocation: false })
        navigate('/usuarios?tour=veterinario')
      } else {
        clearPrerequisiteTour()
      }
      return
    }

    if (modal) return

    const timer = window.setTimeout(() => {
      const manageTarget = document.querySelector('[data-tour="manage-facility-btn"]')
      const addTarget = document.querySelector('[data-tour="add-facility-btn"]')
      if (facilities.length > 0 && manageTarget) {
        startSpotlight?.([
          {
            element: '[data-tour="manage-facility-btn"]',
            title: 'Agrega una ubicación',
            icon: 'map-pin',
            position: 'bottom',
            intro:
              'Haz clic en <strong>Gestionar</strong> para abrir la pestaña Ubicaciones y crear tu primera ubicación.',
          },
        ])
        return
      }
      if (!addTarget) return
      startSpotlight?.([
        {
          element: '[data-tour="add-facility-btn"]',
          title: 'Agrega una sede y ubicación',
          icon: 'map-pin',
          position: 'bottom',
          intro:
            'Haz clic en <strong>Agregar sede</strong> para crear tu primera sede y luego agregar una ubicación.',
        },
      ])
    }, 120)
    return () => {
      window.clearTimeout(timer)
      stopTour?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsTour, loading, locationsLoading, isAdmin, facilities.length, allLocations.length, modal])

  const searched = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return scopedFacilities
    return scopedFacilities.filter((f) =>
      [f.name, f.address, FACILITY_TYPE_LABEL[f.type]].some((v) => v.toLowerCase().includes(q)),
    )
  }, [scopedFacilities, query])
  const table = useTableControls(searched, FACILITY_COLUMNS)
  const filtered = table.rows
  const typeFilter = table.filters.tipo
  const toggleType = (label: string | null) => {
    const current = Array.isArray(typeFilter) ? typeFilter : []
    if (!label) return table.setFilter('tipo', null)
    const next = current.includes(label) ? current.filter((t) => t !== label) : [...current, label]
    table.setFilter('tipo', next.length ? next : null)
  }

  if (loading) return <PageSkeleton label="Cargando sedes…" cards={0} />
  if (fetchError) return <ErrorScreen message={fetchError} onRetry={refetch} />

  const toggleActive = (f: Facility, is_active: boolean) =>
    guard(async () => {
      try {
        await update(f.id, { name: f.name, type: f.type, address: f.address, is_active })
        showToast(
          is_active
            ? `Sede ${f.name} activada`
            : `Sede ${f.name} desactivada: sus registros no se pueden editar hasta activarla`,
        )
      } catch (e) {
        reportError(e)
      }
    })

  return (
    <div className="p-4 md:p-6 lg:p-8 space-y-4 md:space-y-6">
      <PageHeader
        title="Sedes de tu operación"
        subtitle="Fincas, salas y corrales donde trabajas. Cada animal, cultivo, insumo y lote pertenece a una sede, así puedes consultar los datos de una sola o de toda la empresa."
        actions={
          <>
            <ClearFiltersButton
              onClick={() => {
                setQuery('')
                table.reset()
              }}
              disabled={!query && !table.isDirty}
            />
            {isAdmin && (
              <Button
                variant="secondary"
                size="md"
                iconLeft={<Icon name="users" size={15} />}
                onClick={() => setAccessFor('')}
              >
                Accesos por sede
              </Button>
            )}
            {isAdmin && (
              <Button
                variant="primary"
                size="md"
                data-tour="add-facility-btn"
                iconLeft={<Icon name="map-pin" size={15} />}
                className="max-md:fixed max-md:right-4 max-md:bottom-[102px] max-md:z-30 max-md:h-13 max-md:rounded-[16px] max-md:px-5 max-md:text-base max-md:shadow-fab"
                onClick={() => {
                  stopTour?.()
                  guard(() =>
                    atFacilityLimit
                      ? setPlanLimit({ nextPlan: facilityLimit?.next_plan ?? null })
                      : setModal({ kind: 'new' }),
                  )
                }}
              >
                Agregar sede
              </Button>
            )}
          </>
        }
      />

      <SummaryCards
        columns={seatLimit !== null ? 3 : 2}
        tiles={[
          { value: scopedFacilities.length, label: 'Sedes' },
          { value: activeCount, label: 'Activas' },
          { value: scopedLocations.length, label: 'Ubicaciones', tone: 'info' },
        ]}
      >
        {(open) => (
          <>
            <KpiCard
              label="Sedes"
              icon={<Icon name="building-2" size={20} />}
              value={scopedFacilities.length}
              sub={`${activeCount} ${activeCount === 1 ? 'activa' : 'activas'} · ${scopedFacilities.length - activeCount} ${scopedFacilities.length - activeCount === 1 ? 'inactiva' : 'inactivas'}`}
            >
              <KpiDistribution
                label="Sedes por tipo"
                open={open}
                empty={<KpiEmpty>Ninguna sede registrada</KpiEmpty>}
                note="Una sede inactiva guarda sus registros, pero no se pueden editar hasta activarla."
                items={FACILITY_TYPES.map((t) => {
                  const ofType = scopedFacilities.filter((f) => f.type === t)
                  return {
                    key: t,
                    label: FACILITY_TYPE_LABEL[t],
                    count: ofType.length,
                    barClass: TYPE_BAR[t],
                    chipClass: toneChip[TYPE_TONE[t]],
                    icon: <Icon name={TYPE_ICON[t]} size={15} />,
                    tooltip: (
                      <ChartTooltip
                        title={`Sedes: ${FACILITY_TYPE_LABEL[t]}`}
                        rows={[
                          ...ofType.slice(0, 6).map((facility) => ({
                            label: facility.name,
                            value: `${facility.address?.trim() || 'Sin dirección'} · ${facility.is_active ? 'Activa' : 'Inactiva'}`,
                          })),
                          ...(ofType.length > 6
                            ? [{ label: 'Más sedes', value: `${ofType.length - 6} adicionales` }]
                            : []),
                        ]}
                      />
                    ),
                  }
                })}
              />
            </KpiCard>

            <KpiCard
              label="Ubicaciones"
              icon={<Icon name="map-pin" size={20} />}
              value={scopedLocations.length}
              sub="potreros, galpones y demás lugares de las sedes"
            >
              <KpiDistribution
                label="Ubicaciones por sede"
                open={open}
                empty={<KpiEmpty>Ninguna ubicación registrada</KpiEmpty>}
                note="Son los lugares disponibles para seleccionar en los formularios de registro."
                items={scopedFacilities.map((f) => ({
                  key: f.id,
                  label: f.name,
                  count: scopedLocations.filter((l) => l.facility === f.id).length,
                  barClass: TYPE_BAR[f.type],
                  chipClass: toneChip[TYPE_TONE[f.type]],
                  icon: <Icon name={TYPE_ICON[f.type]} size={15} />,
                  tooltip: (
                    <ChartTooltip
                      title={`Ubicaciones de ${f.name}`}
                      rows={scopedLocations
                        .filter((location) => location.facility === f.id)
                        .slice(0, 6)
                        .map((location) => ({ label: location.name, value: f.name }))}
                    />
                  ),
                }))}
              />
            </KpiCard>

            {seatLimit !== null && (
              <KpiCard
                label="Cupo del plan"
                icon={<Icon name="map-pin-plus" size={20} />}
                // Full quota: yellow. Otherwise the count of used seats only informs; a
                // `warn` count of 0 would read as "no data" and blank the bar and chips.
                status={
                  atFacilityLimit
                    ? { kind: 'warn', count: facilitiesUsed }
                    : { kind: 'info', count: facilitiesUsed }
                }
                value={`${facilitiesUsed} de ${seatLimit}`}
                sub={
                  atFacilityLimit
                    ? 'cupo de sedes lleno'
                    : `sedes del plan · ${Math.max(seatLimit - facilitiesUsed, 0)} disponibles`
                }
              >
                <KpiDistribution
                  label="Cupo de sedes del plan"
                  open={open}
                  empty={<KpiEmpty>Ninguna sede incluida en el cupo actual del plan</KpiEmpty>}
                  note="Cuenta todas las sedes de la empresa, activas e inactivas."
                  items={[
                    {
                      key: 'usadas',
                      label: 'Usadas',
                      count: facilitiesUsed,
                      barClass: atFacilityLimit ? 'bg-destructive' : undefined,
                    },
                    {
                      key: 'libres',
                      label: 'Disponibles',
                      count: Math.max(seatLimit - facilitiesUsed, 0),
                      barClass: 'bg-success',
                    },
                  ]}
                />
              </KpiCard>
            )}
          </>
        )}
      </SummaryCards>

      <div className="flex flex-col gap-3 md:rounded-xl md:border md:border-border md:bg-white md:px-4 md:py-3.5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <SearchField
            variant="toolbar"
            placeholder="Buscar por nombre, tipo o dirección…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <ChipGroup
            label="Tipo de sede"
            className="md:gap-2"
            all={{
              active: !Array.isArray(typeFilter) || typeFilter.length === 0,
              count: searched.length,
              onClick: () => toggleType(null),
            }}
          >
            {FACILITY_TYPES.map((type) => {
              const label = FACILITY_TYPE_LABEL[type]
              const count = searched.filter((f) => f.type === type).length
              const active = Array.isArray(typeFilter) && typeFilter.includes(label)
              return (
                <Chip
                  key={type}
                  active={active}
                  count={count}
                  onClick={() => toggleType(label)}
                  className="max-md:h-9"
                >
                  {label}
                </Chip>
              )
            })}
          </ChipGroup>
        </div>
        <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between md:border-t md:border-border md:pt-3">
          <div className="flex gap-2 overflow-x-auto max-md:-mx-4 max-md:px-4 max-md:pb-0.5 md:flex-wrap">
            {FACILITY_COLUMNS.filter((c) => c.key !== 'tipo').map((c) => (
              <FilterButton
                key={c.key}
                label={c.label}
                kind={c.filter === 'none' ? 'text' : c.filter}
                options={table.options[c.key]}
                search={c.search}
                maxDate={c.maxDate}
                value={table.filters[c.key] ?? null}
                onChange={(v) => table.setFilter(c.key, v)}
              />
            ))}
          </div>
          <SortControl
            options={FACILITY_COLUMNS.map((c) => ({ value: c.key, label: c.label }))}
            sortKey={table.sortKey}
            sortDir={table.sortDir}
            onChange={(key) => (key ? table.onSort(key) : table.clearSort())}
            onToggleDir={() => table.sortKey && table.onSort(table.sortKey)}
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-border bg-white">
          <EmptyState
            icon="building-2"
            title="Sin sedes registradas"
            description={
              facilities.length === 0
                ? 'Agrega tu primera sede para comenzar.'
                : 'No hay sedes que coincidan con la búsqueda.'
            }
            filtered={facilities.length > 0}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-3.5 md:grid-cols-[repeat(auto-fill,minmax(440px,1fr))]">
          {filtered.map((f) => (
            <article
              key={f.id}
              className={cn(
                'flex flex-col gap-3.5 rounded-xl border border-border bg-white p-[18px]',
                !f.is_active && 'opacity-60',
              )}
            >
              <div className="flex items-start gap-3">
                <span
                  className={cn(
                    'flex size-11 shrink-0 items-center justify-center rounded-xl',
                    toneChip[TYPE_TONE[f.type]],
                  )}
                >
                  <Icon name={TYPE_ICON[f.type]} size={20} />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <h3 className="m-0 text-base font-semibold text-foreground">
                    {f.name}
                    <DirtyIndicator isDirty={f._dirty} />
                  </h3>
                  <p className="m-0 flex items-center gap-1 text-xs text-muted-foreground">
                    <Icon name="map-pin" size={14} className="shrink-0" />
                    {f.address || 'Sin dirección'}
                  </p>
                </div>
                <span className="rounded-sm bg-muted px-2 py-[3px] text-2xs font-semibold text-muted-foreground">
                  {FACILITY_TYPE_LABEL[f.type]}
                </span>
              </div>
              <FacilityLocationCards
                facilityId={f.id}
                onOpen={(location) => setPlace({ facility: f, location, step: 'info' })}
              />
              {isAdmin && <FacilityUsers users={usersOf(f.id)} />}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-muted pt-3">
                {isAdmin ? (
                  <Switch
                    checked={f.is_active}
                    onCheckedChange={(v) => toggleActive(f, v)}
                    label={f.is_active ? 'Activa' : 'Inactiva'}
                  />
                ) : (
                  <Badge tone={f.is_active ? 'success' : 'neutral'}>
                    {f.is_active ? 'Activa' : 'Inactiva'}
                  </Badge>
                )}
                {isAdmin && (
                  <Button
                    variant="primary"
                    size="sm"
                    data-tour={f.id === filtered[0]?.id ? 'manage-facility-btn' : undefined}
                    iconLeft={<Icon name="settings-2" size={14} />}
                    onClick={() => {
                      stopTour?.()
                      setModal({ kind: 'detail', row: f })
                    }}
                  >
                    Gestionar
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {facilityLimit?.limit != null && (
        <p className="m-0 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Icon name="info" size={14} className="shrink-0" />
          Tu plan permite hasta {facilityLimit.limit} {facilityLimit.limit === 1 ? 'sede' : 'sedes'}
          .
        </p>
      )}

      {modal?.kind === 'new' && (
        <FacilityForm
          title="Nueva sede"
          sub="Registra una finca, sala o corral de tu operación."
          onCancel={() => setModal(null)}
          onSave={async (draft) => {
            try {
              const wasFirst = facilities.length === 0
              await create(draft)
              finishModal()
              showToast(`Sede ${draft.name} agregada`)
              if (returnToPanel && wasFirst) {
                navigate('/panel', { replace: true })
              }
            } catch (e) {
              reportError(e)
            }
          }}
        />
      )}
      {modal?.kind === 'detail' && (
        <FacilityDetailModal
          facility={facilities.find((x) => x.id === modal.row.id) ?? modal.row}
          users={usersOf(modal.row.id)}
          canManage={isAdmin}
          onClose={() => setModal(null)}
          onOpenLocation={(location) => setPlace({ facility: modal.row, location, step: 'info' })}
          onEdit={() => guard(() => setModal({ kind: 'edit', row: modal.row }))}
          onDelete={() => guard(() => setModal({ kind: 'delete', row: modal.row }))}
        />
      )}
      {modal?.kind === 'edit' && (
        <FacilityEditModal
          facility={facilities.find((x) => x.id === modal.row.id) ?? modal.row}
          onClose={() => setModal(null)}
          onSaved={finishModal}
          onSaveFacility={async (draft) => {
            await update(modal.row.id, draft)
          }}
          onDone={showToast}
        />
      )}
      {modal?.kind === 'delete' && (
        <DeleteConfirmModal
          title="Eliminar sede"
          question={
            <>
              ¿Seguro que quieres eliminar <strong>{modal.row.name}</strong> del registro?
            </>
          }
          guidance="Úsalo solo si la creaste por error: sus registros quedan en pausa, sin editar ni eliminar. Si la sede dejó de operar por un tiempo, cambia su estado a «Inactiva» en «Editar»."
          onCancel={() => setModal(null)}
          onConfirm={async () => {
            try {
              await remove(modal.row.id)
              finishModal()
              showToast(`Sede ${modal.row.name} eliminada`)
            } catch (e) {
              reportError(e)
            }
          }}
        >
          <DeleteImpact facilityId={modal.row.id} />
        </DeleteConfirmModal>
      )}

      {accessFor !== undefined && (
        <FacilityAccessModal
          initialFacilityId={accessFor || undefined}
          onClose={() => setAccessFor(undefined)}
          onDone={showToast}
        />
      )}
      {place?.step === 'info' && (
        <LocationDetailModal
          facility={place.facility}
          location={place.location}
          canManage={isAdmin}
          onClose={() => setPlace(null)}
          onEdit={() => guard(() => setPlace({ ...place, step: 'edit' }))}
          onDelete={() => guard(() => setPlace({ ...place, step: 'delete' }))}
          onManage={() => guard(() => setPlace({ ...place, step: 'move' }))}
        />
      )}
      {place?.step === 'edit' && (
        <LocationEditModal
          location={place.location}
          taken={(name, exceptId) =>
            allLocations.some(
              (l) =>
                l.facility === place.facility.id &&
                l.id !== exceptId &&
                l.name.trim().localeCompare(name, 'es', { sensitivity: 'base' }) === 0,
            )
          }
          onCancel={() => setPlace({ ...place, step: 'info' })}
          onSave={async (name) => {
            try {
              await renameLocation(place.location.id, name)
              showToast(`Ubicación ${place.location.name} ahora se llama ${name}`)
              setPlace({ ...place, location: { ...place.location, name }, step: 'info' })
            } catch (e) {
              reportError(e)
            }
          }}
        />
      )}
      {place?.step === 'delete' && (
        <DeleteConfirmModal
          title="Eliminar ubicación"
          question={
            <>
              ¿Seguro que quieres eliminar <strong>{place.location.name}</strong> de{' '}
              {place.facility.name}?
            </>
          }
          guidance="Solo la quita de la lista que ofrecen los formularios: los registros que la usan conservan el nombre. Si cambió de nombre, usa «Editar»."
          onCancel={() => setPlace({ ...place, step: 'info' })}
          onConfirm={async () => {
            try {
              await removeLocation(place.location.id)
              showToast(`Ubicación ${place.location.name} eliminada`)
              setPlace(null)
            } catch (e) {
              reportError(e)
            }
          }}
        />
      )}
      {place?.step === 'move' && (
        <LocationMoveModal
          location={place.location}
          from={place.facility}
          facilities={facilities}
          onCancel={() => setPlace({ ...place, step: 'info' })}
          onSave={async (facilityId) => {
            try {
              await moveLocation(place.location.id, facilityId)
              const to = facilities.find((x) => x.id === facilityId)
              showToast(`Ubicación ${place.location.name} movida a ${to?.name ?? 'otra sede'}`)
              setPlace(null)
            } catch (e) {
              reportError(e)
            }
          }}
        />
      )}
      {planLimit && tenantStatus && (
        <PlanLimitModal
          kind="facilities"
          plan={tenantStatus.plan}
          nextPlan={planLimit.nextPlan}
          onClose={() => setPlanLimit(undefined)}
        />
      )}
      {blockModal && <TrialBlockModal onClose={() => setBlockModal(false)} />}
      {pastDueModal && <PastDueModal onClose={() => setPastDueModal(false)} />}
    </div>
  )
}

/** What a facility card shows, filtered and sorted like a table column. */
const FACILITY_COLUMNS: ColumnDef<Facility>[] = [
  col({ key: 'nombre', label: 'Nombre de la sede', filter: 'list', value: (f) => f.name }),
  col({
    key: 'tipo',
    label: 'Tipo de sede',
    filter: 'list',
    value: (f) => FACILITY_TYPE_LABEL[f.type],
  }),
  col({ key: 'direccion', label: 'Dirección', filter: 'list', value: (f) => f.address }),
  col({
    key: 'estado',
    label: 'Estado de la sede',
    filter: 'list',
    search: false,
    options: ['Activa', 'Inactiva'],
    value: (f) => (f.is_active ? 'Activa' : 'Inactiva'),
  }),
  col({
    key: 'created_at',
    label: 'Fecha de creación',
    filter: 'date',
    maxDate: todayInBogota(),
    value: (f) => f.created_at,
  }),
]

export function FacilitiesPage() {
  return (
    <AppLayout activeNav="facilities">
      <FacilitiesContent />
    </AppLayout>
  )
}
