import { Building2, Search, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppLayout } from '@/components/layout/AppLayout'
import { EmptyState } from '@/components/molecules/empty-state'
import { InputGroup } from '@/components/molecules/input-group'
import { ModalFrame } from '@/components/molecules/modal-frame'
import { PageHeader } from '@/components/molecules/page-header'
import { SearchField } from '@/components/molecules/search-field'
import { toneChip, type Tone } from '@/components/molecules/tones'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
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
import { facilityLimitBlockedMessage, facilityLimitForPlan } from '@/lib/plan'
import { cn } from '@/lib/utils'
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
  const [draft, setDraft] = useState<FacilityDraft>(
    initial
      ? {
          name: initial.name,
          type: initial.type,
          address: initial.address,
          is_active: initial.is_active,
        }
      : EMPTY_DRAFT,
  )
  const [saving, setSaving] = useState(false)
  const valid = draft.name.trim().length > 0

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
      <div className="space-y-4">
        <InputGroup id="facility-name" label="Nombre" required size="lg">
          <Input
            autoFocus
            placeholder="Ej. Finca Santa Rosa"
            value={draft.name}
            onChange={(e) => set('name', (e.target as HTMLInputElement).value)}
          />
        </InputGroup>
        <div className="flex flex-col gap-1.5">
          <span id="facility-type-label" className="text-sm font-medium text-foreground">
            Tipo
          </span>
          <div
            role="radiogroup"
            aria-labelledby="facility-type-label"
            className="grid grid-cols-4 gap-1.5"
          >
            {FACILITY_TYPES.map((t) => {
              const selected = draft.type === t
              return (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => set('type', t)}
                  className={cn(
                    'flex cursor-pointer flex-col items-center gap-1.5 rounded-[10px] border px-1 py-2.5 text-xs font-semibold max-md:min-h-12',
                    'transition-colors duration-[120ms] ease-standard',
                    'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
                    selected
                      ? 'border-primary bg-primary-50 text-primary'
                      : 'border-border bg-white text-foreground hover:bg-muted',
                  )}
                >
                  <Icon name={TYPE_ICON[t]} size={18} />
                  {FACILITY_TYPE_LABEL[t]}
                </button>
              )
            })}
          </div>
        </div>
        <InputGroup id="facility-address" label="Dirección" optional size="lg">
          <Input
            iconLeft={<Icon name="map-pin" size={15} />}
            placeholder="Vereda, municipio, departamento"
            value={draft.address}
            onChange={(e) => set('address', (e.target as HTMLInputElement).value)}
          />
        </InputGroup>
        <Switch
          checked={draft.is_active}
          onCheckedChange={(v) => set('is_active', v)}
          label="Sede activa"
        />
      </div>
    </ModalFrame>
  )
}

function LimitModal({ error, onClose }: { error: FacilityLimitError; onClose: () => void }) {
  return (
    <ModalFrame
      icon={<Icon name="triangle-alert" size={18} />}
      iconTone="warning"
      title="Límite de sedes alcanzado"
      subtitle={`Plan ${error.plan}`}
      onClose={onClose}
      mobile="dialog"
      size="sm"
      footer={
        <>
          <Button variant="secondary" iconLeft={<Icon name="x" size={15} />} onClick={onClose}>
            Cerrar
          </Button>
          <Button
            variant="primary"
            iconLeft={<Icon name="arrow-up-right" size={15} />}
            onClick={() => window.open(error.upgradeUrl, '_blank', 'noopener')}
          >
            Ver planes
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-md text-foreground">{error.message}</p>
        <p className="text-sm text-muted-foreground">
          Tienes {error.currentCount} de {error.limit}{' '}
          {error.limit === 1 ? 'sede disponible' : 'sedes disponibles'}.
        </p>
      </div>
    </ModalFrame>
  )
}

function FacilitiesContent() {
  const navigate = useNavigate()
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

  // Client-side mirror of `FACILITY_LIMITS` in `back/facilities/views.py`, so
  // the button is disabled before the request instead of only after the 400.
  // `facilities` already excludes soft-deleted rows (same as the backend
  // queryset the limit counts against) and keeps inactive ones, so its length
  // is the same count the backend would reject on.
  const facilityLimit = facilityLimitForPlan(tenantStatus)
  const atFacilityLimit = facilityLimit !== null && facilities.length >= facilityLimit
  const facilityLimitTooltip =
    atFacilityLimit && tenantStatus ? facilityLimitBlockedMessage(tenantStatus.plan) : undefined

  const [query, setQuery] = useState('')
  const [modal, setModal] = useState<ModalState | null>(null)
  const [limitError, setLimitError] = useState<FacilityLimitError | null>(null)
  const [blockModal, setBlockModal] = useState(false)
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

  // The plan cap only applies on create, so the error surfaces as its own modal
  // with the upgrade link the backend sends; everything else is a toast.
  const reportError = (e: unknown) => {
    if (e instanceof FacilityLimitError) {
      setModal(null)
      setLimitError(e)
      return
    }
    showToast(e instanceof Error ? e.message : String(e), 'error')
  }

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
        showToast(`${f.name} ${is_active ? 'activada' : 'desactivada'}`)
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
                onClick={() => navigate('/sedes/permisos')}
              >
                Accesos por sede
              </Button>
            )}
            {isAdmin && (
              <Button
                variant="primary"
                size="md"
                iconLeft={<Icon name="plus" size={15} />}
                disabled={atFacilityLimit}
                title={facilityLimitTooltip}
                className="max-md:fixed max-md:right-4 max-md:bottom-[102px] max-md:z-30 max-md:h-13 max-md:rounded-[16px] max-md:px-5 max-md:text-base max-md:shadow-fab"
                onClick={() => guard(() => setModal({ kind: 'new' }))}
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
                  <h3 className="m-0 text-base font-semibold text-foreground">{f.name}</h3>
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
                      onClick={() => navigate('/sedes/permisos')}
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

      {facilityLimit !== null && (
        <p className="m-0 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Icon name="info" size={14} className="shrink-0" />
          Tu plan permite hasta {facilityLimit} {facilityLimit === 1 ? 'sede' : 'sedes'}.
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
          title={`Editar — ${modal.row.name}`}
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
          <p className="m-0 text-md text-foreground">
            ¿Seguro que quieres eliminar <strong>{modal.row.name}</strong> del registro?
          </p>
        </ModalFrame>
      )}

      {limitError && <LimitModal error={limitError} onClose={() => setLimitError(null)} />}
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
