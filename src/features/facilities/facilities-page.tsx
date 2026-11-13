import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import { Notice } from '@/components/molecules/notice'
import { countFacilityRecords, type FacilityRecordCount } from '@/lib/facilityLock'
import { FormGrid } from '@/components/molecules/form-grid'
import { CustomSelect } from '@/components/shared/form-fields'
import { Building2, Search, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AppLayout } from '@/components/layout/AppLayout'
import { EmptyState } from '@/components/molecules/empty-state'
import { InputGroup } from '@/components/molecules/input-group'
import { ModalFrame } from '@/components/molecules/modal-frame'
import { PageHeader } from '@/components/molecules/page-header'
import { SearchField } from '@/components/molecules/search-field'
import { toneChip, type Tone } from '@/components/molecules/tones'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { PlanLimitModal } from '@/components/shared/PlanLimitModal'
import { TrialBlockModal } from '@/components/shared/TrialBlockModal'
import { PastDueModal } from '@/components/shared/PastDueModal'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { IconButton } from '@/components/ui/icon-button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { useFacilities } from '@/hooks/useFacilities'
import { useRole } from '@/hooks/useRole'
import { useTenantStatus } from '@/hooks/useTenantStatus'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { resolvePlanLimit } from '@/lib/plan'
import { TENANT_STATUS_CHANGED } from '@/lib/operation'
import { cn } from '@/lib/utils'
import { FacilityAccessModal } from './facility-access-modal'
import { FacilityLimitError } from './facilitiesService'
import { FACILITY_TYPES, FACILITY_TYPE_LABEL } from './types'
import type { Facility, FacilityDraft, FacilityType } from './types'

type ModalState =
  { kind: 'new' } | { kind: 'edit'; row: Facility } | { kind: 'delete'; row: Facility }

const EMPTY_DRAFT: FacilityDraft = { name: '', type: 'farm', address: '', is_active: true }

const TYPE_ICON: Record<FacilityType, string> = {
  farm: 'tractor',
  room: 'warehouse',
  pen: 'fence',
  other: 'shapes',
}

const TYPE_TONE: Record<FacilityType, Tone> = {
  farm: 'success',
  room: 'info',
  pen: 'accent',
  other: 'neutral',
}

const STATUS_ACTIVE = 'Activa'
const STATUS_INACTIVE = 'Inactiva'
const STATUS_ICON: Record<string, string> = {
  [STATUS_ACTIVE]: 'circle-check',
  [STATUS_INACTIVE]: 'circle-pause',
}
const TYPE_BY_LABEL = Object.fromEntries(
  FACILITY_TYPES.map((t) => [FACILITY_TYPE_LABEL[t], t]),
) as Record<string, FacilityType>
const TYPE_ICON_BY_LABEL = Object.fromEntries(
  FACILITY_TYPES.map((t) => [FACILITY_TYPE_LABEL[t], TYPE_ICON[t]]),
)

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
          <Button variant="secondary" iconLeft={<Icon name="x" size={15} />} onClick={onCancel}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            iconLeft={<Icon name="save" size={15} />}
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
          >
            Guardar sede
          </Button>
        </>
      }
    >
      <FormGrid>
        <InputGroup id="facility-name" label="Nombre" required size="lg">
          <Input
            autoFocus
            placeholder="Ej. Finca Santa Rosa"
            value={draft.name}
            onChange={(e) => set('name', (e.target as HTMLInputElement).value)}
          />
        </InputGroup>
        <InputGroup id="facility-type" label="Tipo" required size="lg">
          <CustomSelect
            value={FACILITY_TYPE_LABEL[draft.type]}
            options={FACILITY_TYPES.map((t) => FACILITY_TYPE_LABEL[t])}
            icons={TYPE_ICON_BY_LABEL}
            onChange={(label) => set('type', TYPE_BY_LABEL[label])}
          />
        </InputGroup>
        <InputGroup id="facility-address" label="Dirección" required size="lg">
          <Input
            iconLeft={<Icon name="map-pin" size={15} />}
            placeholder="Vereda, municipio, departamento"
            value={draft.address}
            onChange={(e) => set('address', (e.target as HTMLInputElement).value)}
          />
        </InputGroup>
        <InputGroup id="facility-status" label="Estado de la sede" required size="lg">
          <CustomSelect
            value={draft.is_active ? STATUS_ACTIVE : STATUS_INACTIVE}
            options={[STATUS_ACTIVE, STATUS_INACTIVE]}
            icons={STATUS_ICON}
            onChange={(v) => set('is_active', v === STATUS_ACTIVE)}
          />
        </InputGroup>
      </FormGrid>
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

  const [query, setQuery] = useState('')
  const [modal, setModal] = useState<ModalState | null>(null)
  // `undefined`: closed; otherwise the facility to open it on (`''` picks the first).
  const [accessFor, setAccessFor] = useState<string | undefined>(undefined)
  const [blockModal, setBlockModal] = useState(false)
  // `undefined`: closed. Otherwise the plan to upgrade to, `null` when there is none.
  const [planLimit, setPlanLimit] = useState<{ nextPlan: string | null } | undefined>(undefined)
  const [pastDueModal, setPastDueModal] = useState(false)
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'error' } | null>(null)

  const showToast = (text: string, kind: 'ok' | 'error' = 'ok') => {
    setToast({ text, kind })
    setTimeout(() => setToast(null), 3000)
  }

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
      setModal(null)
      setPlanLimit({ nextPlan: e.nextPlan })
      window.dispatchEvent(new Event(TENANT_STATUS_CHANGED))
      return
    }
    showToast(e instanceof Error ? e.message : String(e), 'error')
  }

  // `/sedes?nueva=1` is the direct way in from the "create your first facility"
  // dialog and the onboarding: it opens the creation form once, then clears itself.
  const [searchParams, setSearchParams] = useSearchParams()
  const wantsNew = searchParams.get('nueva') === '1'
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
    setSearchParams({}, { replace: true })
    if (!isAdmin) return
    guard(() =>
      atFacilityLimit
        ? setPlanLimit({ nextPlan: facilityLimit?.next_plan ?? null })
        : setModal({ kind: 'new' }),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsNew, loading, isAdmin])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return facilities
    return facilities.filter((f) =>
      [f.name, f.address, FACILITY_TYPE_LABEL[f.type]].some((v) => v.toLowerCase().includes(q)),
    )
  }, [facilities, query])

  if (loading) return <div className="p-6 text-sm text-muted-foreground">Cargando sedes…</div>
  if (fetchError) return <ErrorScreen message={fetchError} onRetry={refetch} />

  const toggleActive = (f: Facility, is_active: boolean) =>
    guard(async () => {
      try {
        await update(f.id, { name: f.name, type: f.type, address: f.address, is_active })
        showToast(
          is_active
            ? `${f.name} activada`
            : `${f.name} desactivada: sus registros no se pueden editar hasta activarla`,
        )
      } catch (e) {
        reportError(e)
      }
    })

  return (
    <div className="p-4 md:p-6 lg:p-8 space-y-4 md:space-y-6">
      <PageHeader
        title="Sedes"
        subtitle="Fincas, salas y corrales donde opera tu producción."
        actions={
          <>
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
                iconLeft={<Icon name="map-pin" size={15} />}
                className="max-md:fixed max-md:right-4 max-md:bottom-[102px] max-md:z-30 max-md:h-13 max-md:rounded-[16px] max-md:px-5 max-md:text-base max-md:shadow-fab"
                onClick={() =>
                  guard(() =>
                    atFacilityLimit
                      ? setPlanLimit({ nextPlan: facilityLimit?.next_plan ?? null })
                      : setModal({ kind: 'new' }),
                  )
                }
              >
                Nueva sede
              </Button>
            )}
          </>
        }
      />

      <SearchField
        className="w-full max-md:h-12 max-md:rounded-xl md:max-w-[400px]"
        placeholder="Buscar sede, tipo o dirección…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-border bg-white">
          <EmptyState icon={<Search size={22} strokeWidth={1.75} aria-hidden />}>
            <p className="m-0 text-base font-semibold">Sin sedes</p>
            <p className="m-0">
              {facilities.length === 0
                ? 'Todavía no registraste ninguna sede.'
                : 'No hay sedes que coincidan con la búsqueda.'}
            </p>
          </EmptyState>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-[repeat(auto-fill,minmax(340px,1fr))]">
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
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      title="Editar"
                      iconLeft={<Icon name="pencil" size={14} />}
                      onClick={() => guard(() => setModal({ kind: 'edit', row: f }))}
                    >
                      Editar
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      iconLeft={<Icon name="users" size={14} />}
                      onClick={() => setAccessFor(f.id)}
                    >
                      Accesos
                    </Button>
                    <IconButton
                      variant="ghost"
                      size="sm"
                      title="Eliminar"
                      aria-label="Eliminar sede"
                      className="text-destructive hover:text-destructive-900"
                      onClick={() => guard(() => setModal({ kind: 'delete', row: f }))}
                    >
                      <Trash2 size={15} strokeWidth={1.75} aria-hidden />
                    </IconButton>
                  </div>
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
              await create(draft)
              setModal(null)
              showToast(`${draft.name} agregada`)
            } catch (e) {
              reportError(e)
            }
          }}
        />
      )}
      {modal?.kind === 'edit' && (
        <FacilityForm
          title={`Editar ${modal.row.name}`}
          sub="Modifica los datos de la sede y guarda los cambios."
          initial={modal.row}
          onCancel={() => setModal(null)}
          onSave={async (draft) => {
            try {
              await update(modal.row.id, draft)
              setModal(null)
              showToast(`${draft.name} actualizada`)
            } catch (e) {
              reportError(e)
            }
          }}
        />
      )}
      {modal?.kind === 'delete' && (
        <ModalFrame
          icon={<Trash2 size={18} strokeWidth={1.75} aria-hidden />}
          iconTone="danger"
          title="Eliminar sede"
          subtitle="Esta acción no se puede deshacer."
          mobile="dialog"
          size="sm"
          onClose={() => setModal(null)}
          footer={
            <>
              <Button
                variant="secondary"
                iconLeft={<Icon name="x" size={15} />}
                onClick={() => setModal(null)}
              >
                Cancelar
              </Button>
              <Button
                variant="danger"
                iconLeft={<Icon name="trash-2" size={15} />}
                onClick={async () => {
                  try {
                    await remove(modal.row.id)
                    setModal(null)
                    showToast(`${modal.row.name} eliminada`)
                  } catch (e) {
                    reportError(e)
                  }
                }}
              >
                Eliminar
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3">
            <p className="m-0 text-md text-foreground">
              ¿Seguro que quieres eliminar <strong>{modal.row.name}</strong> del registro?
            </p>
            <DeleteImpact facilityId={modal.row.id} />
          </div>
        </ModalFrame>
      )}

      {accessFor !== undefined && (
        <FacilityAccessModal
          initialFacilityId={accessFor || undefined}
          onClose={() => setAccessFor(undefined)}
          onDone={showToast}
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

export function FacilitiesPage() {
  return (
    <AppLayout activeNav="facilities">
      <FacilitiesContent />
    </AppLayout>
  )
}
