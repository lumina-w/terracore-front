import { useMemo, useState } from 'react'
import { EmptyState } from '@/components/molecules/empty-state'
import { ModalFrame } from '@/components/molecules/modal-frame'
import { Notice } from '@/components/molecules/notice'
import { SearchField } from '@/components/molecules/search-field'
import { CustomSelect } from '@/components/shared/form-fields'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Switch } from '@/components/ui/switch'
import { UserPhoto } from '@/components/ui/user-photo'
import { useFacilities } from '@/hooks/useFacilities'
import { useFacilityPermissions } from '@/hooks/useFacilityPermissions'
import { useUsuarios } from '@/hooks/useUsuarios'
import { FACILITY_TYPE_LABEL } from './types'
import type { FacilityType } from './types'

const TYPE_ICON: Record<FacilityType, string> = {
  farm: 'tractor',
  room: 'warehouse',
  pen: 'fence',
  other: 'shapes',
}

const FILTERS = ['all', 'with', 'without'] as const
type Filter = (typeof FILTERS)[number]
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

const keyOf = (facilityId: string, userId: string) => `${facilityId}:${userId}`

/**
 * Who enters each facility, edited from the facility side: pick a facility, switch
 * users on or off, move to another facility and keep going. Changes of every
 * facility are kept as a draft and saved together, like the per-user access form
 * of Usuarios. Admins reach every facility by role, so they are listed apart and
 * never get a switch (the backend answers 400 to a grant for one).
 */
export function FacilityAccessModal({
  initialFacilityId,
  onClose,
  onDone,
}: {
  initialFacilityId?: string
  onClose: () => void
  onDone: (msg: string, kind?: 'ok' | 'error') => void
}) {
  const { facilities, loading: loadingFacilities, error: facilitiesError } = useFacilities()
  const { usuarios, loading: loadingUsers, error: usersError } = useUsuarios()
  const {
    permissions,
    loading: loadingPermissions,
    error: permissionsError,
    grant,
    revoke,
  } = useFacilityPermissions()

  const [pickedId, setPickedId] = useState(initialFacilityId ?? '')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  // Only the switches that differ from the server: key -> wanted access.
  const [changes, setChanges] = useState<Map<string, boolean>>(new Map())
  const [saving, setSaving] = useState(false)

  const facilityId = facilities.some((f) => f.id === pickedId)
    ? pickedId
    : (facilities[0]?.id ?? '')
  const facility = facilities.find((f) => f.id === facilityId)

  const permissionByKey = useMemo(() => {
    const map = new Map<string, string>()
    for (const p of permissions) map.set(keyOf(p.facility, p.user), p.id)
    return map
  }, [permissions])

  const allAccessUsers = useMemo(() => {
    const ids = new Set<string>()
    for (const u of usuarios) if (u.rol === 'Administrador') ids.add(u._uuid)
    for (const p of permissions) {
      if (p.has_all_access === true || p.user_role === 'admin') ids.add(p.user)
    }
    return ids
  }, [usuarios, permissions])

  const admins = usuarios.filter((u) => allAccessUsers.has(u._uuid))
  const members = usuarios.filter((u) => !allAccessUsers.has(u._uuid))

  const hasAccess = (fid: string, userId: string) => {
    const key = keyOf(fid, userId)
    return changes.get(key) ?? permissionByKey.has(key)
  }

  const setAccess = (userIds: string[], on: boolean) =>
    setChanges((prev) => {
      const next = new Map(prev)
      for (const id of userIds) {
        const key = keyOf(facilityId, id)
        if (permissionByKey.has(key) === on) next.delete(key)
        else next.set(key, on)
      }
      return next
    })

  // Facility names can repeat, so the dropdown labels carry the type and, if
  // still equal, a number.
  const facilityLabels = useMemo(() => {
    const seen = new Map<string, number>()
    return facilities.map((f) => {
      const base = `${f.name} (${FACILITY_TYPE_LABEL[f.type]})`
      const n = (seen.get(base) ?? 0) + 1
      seen.set(base, n)
      return { id: f.id, label: n > 1 ? `${base} ${n}` : base, icon: TYPE_ICON[f.type] }
    })
  }, [facilities])
  const labelOf = (id: string) => facilityLabels.find((l) => l.id === id)?.label ?? ''
  const iconsByLabel = Object.fromEntries(facilityLabels.map((l) => [l.label, l.icon]))

  const q = query.trim().toLowerCase()
  const visible = members.filter((u) => {
    if (q && ![u.nombre, u.correo].some((v) => (v ?? '').toLowerCase().includes(q))) return false
    if (filter === 'all') return true
    return hasAccess(facilityId, u._uuid) === (filter === 'with')
  })
  const grantAllLabel = `Dar acceso a ${visible.length === 1 ? '1 usuario' : `${visible.length} usuarios`}`
  const revokeAllLabel = `Quitar acceso a ${visible.length === 1 ? '1 usuario' : `${visible.length} usuarios`}`
  const withAccess = members.filter((u) => hasAccess(facilityId, u._uuid)).length
  const pendingFacilities = new Set([...changes.keys()].map((k) => k.split(':')[0])).size

  const loading = loadingFacilities || loadingUsers || loadingPermissions
  const error = facilitiesError ?? usersError ?? permissionsError

  const save = async () => {
    setSaving(true)
    try {
      for (const [key, on] of changes) {
        const [fid, userId] = key.split(':')
        if (on) await grant(userId, fid)
        else {
          const id = permissionByKey.get(key)
          if (id) await revoke(id)
        }
      }
      setChanges(new Map())
      onDone('Accesos actualizados')
      onClose()
    } catch (e) {
      onDone(e instanceof Error ? e.message : String(e), 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <ModalFrame
      icon={<Icon name="users" size={18} />}
      title="Accesos por sede"
      subtitle="Elige quién entra a cada sede. El rol se edita desde Usuarios."
      onClose={onClose}
      className="tc-modal-soft"
      footer={
        <>
          <Button variant="secondary" iconLeft={<Icon name="x" size={15} />} onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            iconLeft={<Icon name="save" size={15} />}
            disabled={changes.size === 0 || saving}
            loading={saving}
            onClick={save}
          >
            Guardar cambios
          </Button>
        </>
      }
    >
      {loading ? (
        <p className="m-0 text-sm text-muted-foreground">Cargando accesos…</p>
      ) : error ? (
        <Notice tone="error" icon={<Icon name="circle-alert" size={14} className="shrink-0" />}>
          {error}
        </Notice>
      ) : facilities.length === 0 ? (
        <EmptyState icon={<Icon name="building-2" size={22} />}>
          <p className="m-0 text-base font-semibold">Sin sedes</p>
          <p className="m-0">Necesitas al menos una sede registrada para asignar accesos.</p>
        </EmptyState>
      ) : (
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-1.5">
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
            {facility && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="flex min-w-0 items-center gap-1">
                  <Icon name="map-pin" size={13} className="shrink-0" />
                  <span className="truncate">{facility.address || 'Sin dirección'}</span>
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
                <EmptyState icon={<Icon name="search" size={22} />}>
                  <p className="m-0 text-base font-semibold">Sin usuarios</p>
                  <p className="m-0">No hay usuarios que coincidan.</p>
                </EmptyState>
              ) : (
                <ul className="m-0 flex min-w-0 list-none flex-col divide-y divide-muted rounded-xl border border-border bg-white p-0">
                  {visible.map((u) => {
                    const on = hasAccess(facilityId, u._uuid)
                    const pending = changes.has(keyOf(facilityId, u._uuid))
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
                            <span className="truncate">{u.nombre}</span>
                            {pending && (
                              <span
                                className="size-1.5 shrink-0 rounded-pill bg-accent"
                                title="Cambio sin guardar"
                              />
                            )}
                          </span>
                          <span className="truncate text-xs text-muted-foreground">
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
    </ModalFrame>
  )
}
