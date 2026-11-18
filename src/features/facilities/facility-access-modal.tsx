import { ListSkeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/molecules/empty-state'
import { ModalFrame } from '@/components/molecules/modal-frame'
import { Notice } from '@/components/molecules/notice'
import { SearchField } from '@/components/molecules/search-field'
import { CustomSelect } from '@/components/shared/form-fields'
import { Badge } from '@/components/ui/badge'
import { CancelButton, SaveButton } from '@/components/ui/action-buttons'
import { Icon } from '@/components/ui/icon'
import { Switch } from '@/components/ui/switch'
import { UserPhoto } from '@/components/ui/user-photo'

import {
  ACCESS_FILTERS as FILTERS,
  useFacilityAccessDraft,
  type AccessFilter as Filter,
  type FacilityAccessDraft,
} from '@/hooks/useFacilityAccessDraft'

const FILTER_LABEL: Record<Filter, string> = {
  all: 'Todos',
  with: 'Con acceso',
  without: 'Sin acceso',
}
const FILTER_ICON: Record<string, string> = {
  Todos: 'users',
  'Con acceso': 'user-check',
  'Sin acceso': 'user-x',
}

/**
 * Who enters a facility: switch users on or off. With `picker`, a dropdown moves
 * between facilities and the draft keeps the changes of all of them. Admins reach
 * every facility by role, so they are listed apart and never get a switch (the
 * backend answers 400 to a grant for one).
 */
export function FacilityAccessPanel({
  draft,
  picker = true,
}: {
  draft: FacilityAccessDraft
  picker?: boolean
}) {
  const {
    facilities,
    usuarios,
    facilityId,
    facility,
    setPickedId,
    query,
    setQuery,
    filter,
    setFilter,
    changes,
    admins,
    members,
    hasAccess,
    setAccess,
    facilityLabels,
    labelOf,
    iconsByLabel,
    visible,
    grantAllLabel,
    revokeAllLabel,
    withAccess,
    pendingFacilities,
    loading,
    error,
    isPending,
  } = draft
  return (
    <>
      {loading ? (
        <ListSkeleton rows={4} label="Cargando accesos…" />
      ) : error ? (
        <Notice tone="error" icon={<Icon name="circle-alert" size={14} className="shrink-0" />}>
          {error}
        </Notice>
      ) : facilities.length === 0 ? (
        <EmptyState
          icon="building-2"
          title="Sin sedes registradas"
          description="Necesitas al menos una sede registrada para asignar accesos."
        />
      ) : (
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            {picker && (
              <>
                <label htmlFor="access-facility" className="text-sm font-medium text-foreground">
                  Sede
                </label>
                <CustomSelect
                  id="access-facility"
                  value={labelOf(facilityId)}
                  options={facilityLabels.map((l) => l.label)}
                  icons={iconsByLabel}
                  onChange={(label) =>
                    setPickedId(facilityLabels.find((l) => l.label === label)?.id ?? facilityId)
                  }
                />
              </>
            )}
            {facility && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="flex min-w-0 items-center gap-1">
                  <Icon name="map-pin" size={13} className="shrink-0" />
                  <span className="break-words">{facility.address || 'Sin dirección'}</span>
                  {!facility.is_active && ' · Inactiva'}
                </span>
                <Badge tone="info" dot={false}>
                  {withAccess + admins.length} de {usuarios.length} con acceso
                </Badge>
              </div>
            )}
          </div>

          {admins.length > 0 && (
            <div className="flex items-center gap-3 rounded-xl bg-muted px-3.5 py-3">
              <span className="flex shrink-0 -space-x-2">
                {admins.slice(0, 3).map((u) => (
                  <UserPhoto
                    key={u._uuid}
                    src={u.avatar}
                    name={u.nombre}
                    size={28}
                    tone="brand"
                    className="ring-2 ring-muted"
                  />
                ))}
              </span>
              <p className="m-0 text-xs text-muted-foreground">
                <strong className="text-foreground">
                  {admins.length === 1 ? admins[0].nombre : `${admins.length} administradores`}
                </strong>{' '}
                {admins.length === 1 ? 'entra' : 'entran'} a todas las sedes por su rol, también a
                las nuevas.
              </p>
            </div>
          )}

          {members.length === 0 ? (
            <p className="m-0 text-sm text-muted-foreground">
              Aún no hay operarios ni colaboradores. Invítalos desde Usuarios.
            </p>
          ) : (
            <>
              <SearchField
                className="w-full max-md:h-12 max-md:rounded-xl"
                placeholder="Buscar usuario…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2.5">
                <CustomSelect
                  ariaLabel="Mostrar"
                  value={FILTER_LABEL[filter]}
                  options={FILTERS.map((f) => FILTER_LABEL[f])}
                  icons={FILTER_ICON}
                  onChange={(label) =>
                    setFilter(FILTERS.find((f) => FILTER_LABEL[f] === label) ?? 'all')
                  }
                />
                <CustomSelect
                  ariaLabel="Acciones de acceso"
                  value=""
                  placeholder="Acciones"
                  disabled={visible.length === 0}
                  options={[grantAllLabel, revokeAllLabel]}
                  icons={{ [grantAllLabel]: 'user-plus', [revokeAllLabel]: 'user-minus' }}
                  onChange={(label) =>
                    setAccess(
                      visible.map((u) => u._uuid),
                      label === grantAllLabel,
                    )
                  }
                />
              </div>

              {visible.length === 0 ? (
                <EmptyState
                  icon="users"
                  title="Sin usuarios"
                  description="No hay usuarios que coincidan con la búsqueda."
                  filtered
                />
              ) : (
                <ul className="m-0 flex min-w-0 list-none flex-col divide-y divide-muted rounded-xl border border-border bg-white p-0">
                  {visible.map((u) => {
                    const on = hasAccess(facilityId, u._uuid)
                    const pending = isPending(u._uuid)
                    return (
                      <li
                        key={u._uuid}
                        className="flex min-h-14 min-w-0 items-center gap-3 px-3.5 py-2.5"
                      >
                        <UserPhoto
                          src={u.avatar}
                          name={u.nombre}
                          size={36}
                          tone={on ? 'brand' : 'light'}
                        />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-foreground">
                            <span className="break-words">{u.nombre}</span>
                            {pending && (
                              <span
                                className="size-1.5 shrink-0 rounded-pill bg-accent"
                                title="Cambio sin guardar"
                              />
                            )}
                          </span>
                          <span className="break-words text-xs text-muted-foreground">
                            {u.rol}
                            {u.correo ? ` · ${u.correo}` : ''}
                            {u.activo ? '' : ' · Inactivo'}
                          </span>
                        </span>
                        <Switch
                          checked={on}
                          onCheckedChange={(v) => setAccess([u._uuid], v)}
                          label={<span className="sr-only">Acceso de {u.nombre}</span>}
                        />
                      </li>
                    )
                  })}
                </ul>
              )}
            </>
          )}

          {changes.size > 0 && (
            <Notice tone="info" icon={<Icon name="info" size={14} className="shrink-0" />}>
              {changes.size} {changes.size === 1 ? 'cambio' : 'cambios'} sin guardar
              {pendingFacilities > 1 ? ` en ${pendingFacilities} sedes` : ''}.
            </Notice>
          )}
        </div>
      )}
    </>
  )
}

/** "Accesos por sede": every facility in one modal, saved together. */
export function FacilityAccessModal({
  initialFacilityId,
  onClose,
  onDone,
}: {
  initialFacilityId?: string
  onClose: () => void
  onDone: (msg: string, kind?: 'ok' | 'error') => void
}) {
  const draft = useFacilityAccessDraft(initialFacilityId)
  const save = async () => {
    draft.setSaving(true)
    try {
      await draft.save()
      onDone('Accesos actualizados')
      onClose()
    } catch (e) {
      onDone(e instanceof Error ? e.message : String(e), 'error')
    } finally {
      draft.setSaving(false)
    }
  }
  return (
    <ModalFrame
      icon={<Icon name="users" size={18} />}
      title="Accesos por sede"
      subtitle="Elige quién entra a cada sede. El rol se edita desde Usuarios."
      onClose={onClose}
      footer={
        <>
          <CancelButton onClick={onClose} />
          <SaveButton
            disabled={draft.changes.size === 0 || draft.saving}
            loading={draft.saving}
            onClick={save}
          />
        </>
      }
    >
      <FacilityAccessPanel draft={draft} />
    </ModalFrame>
  )
}
