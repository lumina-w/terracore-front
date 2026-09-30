import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { AppLayout } from '@/components/layout/AppLayout'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { TrialBlockModal } from '@/components/shared/TrialBlockModal'
import { PastDueModal } from '@/components/shared/PastDueModal'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Icon } from '@/components/ui/icon'
import { Input } from '@/components/ui/input'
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

function TypeBadge({ value }: { value: FacilityType }) {
  const cls: Record<FacilityType, string> = {
    farm: 'bg-success-100 text-success-foreground border-success-300',
    room: 'bg-info-100 text-info-foreground border-info-300',
    pen: 'bg-accent-50 text-accent-900 border-accent-200',
    other: 'bg-muted text-muted-foreground border-border',
  }
  return (
    <span
      className={cn(
        'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap',
        cls[value],
      )}
    >
      {FACILITY_TYPE_LABEL[value]}
    </span>
  )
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
    <>
      <div className="px-6 py-5 border-b border-border shrink-0">
        <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">{title}</h2>
        <p className="text-sm text-muted-foreground">{sub}</p>
      </div>
      <div className="px-6 py-5 flex-1 overflow-y-auto space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="facility-name" className="text-sm font-medium text-foreground">
            Nombre
          </label>
          <Input
            id="facility-name"
            autoFocus
            placeholder="Finca La Esperanza"
            value={draft.name}
            onChange={(e) => set('name', (e.target as HTMLInputElement).value)}
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="facility-type" className="text-sm font-medium text-foreground">
            Tipo
          </label>
          <select
            id="facility-type"
            value={draft.type}
            onChange={(e) => set('type', e.target.value as FacilityType)}
            className="w-full h-9 pl-3 pr-8 border border-border rounded-lg text-sm text-foreground bg-card cursor-pointer focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring"
          >
            {FACILITY_TYPES.map((t) => (
              <option key={t} value={t}>
                {FACILITY_TYPE_LABEL[t]}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="facility-address" className="text-sm font-medium text-foreground">
            Dirección
          </label>
          <Input
            id="facility-address"
            placeholder="Vereda El Roble, km 4"
            value={draft.address}
            onChange={(e) => set('address', (e.target as HTMLInputElement).value)}
          />
        </div>
        <Checkbox
          checked={draft.is_active}
          onCheckedChange={(v) => set('is_active', !!v)}
          label="Sede activa"
        />
      </div>
      <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
        <Button variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button
          variant="primary"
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
          Guardar
        </Button>
      </div>
    </>
  )
}

function LimitModal({ error, onClose }: { error: FacilityLimitError; onClose: () => void }) {
  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-6 bg-primary-900/40"
      onClick={onClose}
    >
      <div
        className="bg-card shadow-xl w-full max-w-[460px] rounded-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-5 border-b border-border">
          <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">
            Límite de sedes alcanzado
          </h2>
          <p className="text-sm text-muted-foreground">Plan {error.plan}</p>
        </div>
        <div className="px-6 py-5 space-y-3">
          <p className="text-sm text-foreground">{error.message}</p>
          <p className="text-sm text-muted-foreground">
            Tienes {error.currentCount} de {error.limit}{' '}
            {error.limit === 1 ? 'sede disponible' : 'sedes disponibles'}.
          </p>
        </div>
        <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted">
          <Button variant="secondary" onClick={onClose}>
            Cerrar
          </Button>
          <Button
            variant="primary"
            iconLeft={<Icon name="arrow-up-right" size={15} />}
            onClick={() => window.open(error.upgradeUrl, '_blank', 'noopener')}
          >
            Ver planes
          </Button>
        </div>
      </div>
    </div>,
    document.body,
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

  return (
    <div className="p-4 md:p-6 lg:p-8 space-y-4 md:space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">Sedes</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Fincas, salas y corrales donde opera tu producción.
          </p>
        </div>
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
      </div>

      <div className="flex flex-col gap-2 min-[900px]:flex-row min-[900px]:items-center min-[900px]:justify-between w-full">
        <div className="flex-1 min-w-0 min-[900px]:max-w-[400px]">
          <Input
            iconLeft={<Icon name="search" size={16} />}
            placeholder="Buscar sede, tipo o dirección…"
            value={query}
            onChange={(e) => setQuery((e.target as HTMLInputElement).value)}
          />
        </div>
        {isAdmin && (
          <Button
            variant="primary"
            size="md"
            iconLeft={<Icon name="plus" size={15} />}
            disabled={atFacilityLimit}
            title={facilityLimitTooltip}
            onClick={() => guard(() => setModal({ kind: 'new' }))}
          >
            Nueva sede
          </Button>
        )}
      </div>

      {/* Mobile card list */}
      <div className="md:hidden space-y-3">
        {filtered.length === 0 && (
          <div className="py-12 px-5 text-center text-sm text-muted-foreground">
            <p className="text-base font-semibold text-muted-foreground mb-1">Sin sedes</p>
            <p>No hay sedes que coincidan con la búsqueda.</p>
          </div>
        )}
        {filtered.map((f) => (
          <div key={f.id} className="bg-card border border-border rounded-lg p-4">
            <div className="mb-3">
              <p className="font-semibold text-foreground text-sm leading-snug">{f.name}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{f.address || 'Sin dirección'}</p>
            </div>
            <div className="mb-3 flex items-center gap-2">
              <TypeBadge value={f.type} />
              {!f.is_active && (
                <span className="text-xs font-medium text-muted-foreground">Inactiva</span>
              )}
            </div>
            {isAdmin && (
              <div className="flex gap-2 border-t border-border pt-3">
                <button
                  onClick={() => guard(() => setModal({ kind: 'edit', row: f }))}
                  className="flex-1 h-8 rounded-md inline-flex items-center justify-center gap-1.5 text-xs font-medium text-muted-foreground bg-muted hover:bg-border transition-colors duration-[120ms] cursor-pointer"
                >
                  <Icon name="pencil" size={14} /> Editar
                </button>
                <button
                  onClick={() => guard(() => setModal({ kind: 'delete', row: f }))}
                  className="flex-1 h-8 rounded-md inline-flex items-center justify-center gap-1.5 text-xs font-medium text-destructive bg-destructive-100 hover:bg-destructive-200 transition-colors duration-[120ms] cursor-pointer"
                >
                  <Icon name="trash-2" size={14} /> Eliminar
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Table */}
      <div className="hidden md:block bg-card border border-border rounded-lg shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <th className="bg-muted border-b border-border text-left px-4 py-3.5 text-xs font-semibold text-muted-foreground">
                  Nombre
                </th>
                <th className="bg-muted border-b border-border text-left px-4 py-3.5 text-xs font-semibold text-muted-foreground">
                  Tipo
                </th>
                <th className="bg-muted border-b border-border text-left px-4 py-3.5 text-xs font-semibold text-muted-foreground hidden lg:table-cell">
                  Dirección
                </th>
                <th className="bg-muted border-b border-border text-left px-4 py-3.5 text-xs font-semibold text-muted-foreground">
                  Estado
                </th>
                {isAdmin && (
                  <th className="bg-muted border-b border-border text-right px-4 py-3.5 text-xs font-semibold text-muted-foreground whitespace-nowrap">
                    Acciones
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={isAdmin ? 5 : 4}>
                    <div className="py-16 px-5 text-center text-sm text-muted-foreground">
                      <p className="text-base font-semibold text-muted-foreground mb-1">
                        Sin sedes
                      </p>
                      <p>
                        {facilities.length === 0
                          ? 'Todavía no registraste ninguna sede.'
                          : 'No hay sedes que coincidan con la búsqueda.'}
                      </p>
                    </div>
                  </td>
                </tr>
              )}
              {filtered.map((f) => (
                <tr
                  key={f.id}
                  className="border-b border-border last:border-0 hover:bg-muted/50 transition-colors duration-[120ms]"
                >
                  <td className="px-4 py-3.5">
                    <p className="text-sm font-semibold text-foreground">{f.name}</p>
                  </td>
                  <td className="px-4 py-3.5">
                    <TypeBadge value={f.type} />
                  </td>
                  <td className="px-4 py-3.5 text-sm text-muted-foreground hidden lg:table-cell">
                    {f.address || '—'}
                  </td>
                  <td className="px-4 py-3.5 text-sm">
                    {f.is_active ? (
                      <span className="text-success-foreground font-medium">Activa</span>
                    ) : (
                      <span className="text-muted-foreground">Inactiva</span>
                    )}
                  </td>
                  {isAdmin && (
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <button
                        title="Editar"
                        onClick={() => guard(() => setModal({ kind: 'edit', row: f }))}
                        className="w-[30px] h-[30px] rounded-md inline-flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-[120ms] cursor-pointer"
                      >
                        <Icon name="pencil" size={15} />
                      </button>
                      <button
                        title="Eliminar"
                        onClick={() => guard(() => setModal({ kind: 'delete', row: f }))}
                        className="w-[30px] h-[30px] rounded-md inline-flex items-center justify-center text-destructive hover:bg-destructive-100 hover:text-destructive-900 transition-colors duration-[120ms] cursor-pointer"
                      >
                        <Icon name="trash-2" size={15} />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modal &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center md:p-6 bg-primary-900/40"
            onClick={() => setModal(null)}
          >
            <div
              className="bg-card shadow-xl w-full h-full md:rounded-xl md:max-w-[560px] md:h-auto md:max-h-[calc(100vh-48px)] flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {modal.kind === 'new' && (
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
              {modal.kind === 'edit' && (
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
              {modal.kind === 'delete' && (
                <>
                  <div className="px-6 py-5 border-b border-border shrink-0">
                    <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">
                      Eliminar sede
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      Esta acción no se puede deshacer.
                    </p>
                  </div>
                  <div className="px-6 py-5 flex-1">
                    <p className="text-sm">
                      ¿Seguro que quieres eliminar <strong>{modal.row.name}</strong> del registro?
                    </p>
                  </div>
                  <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
                    <Button variant="secondary" onClick={() => setModal(null)}>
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
                  </div>
                </>
              )}
            </div>
          </div>,
          document.body,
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
