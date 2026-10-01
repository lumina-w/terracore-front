import { useEffect, useMemo, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { AppLayout } from '@/components/layout/AppLayout'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { EmptyState } from '@/components/molecules/empty-state'
import { ListRow } from '@/components/molecules/list-row'
import { PageHeader } from '@/components/molecules/page-header'
import { SearchField } from '@/components/molecules/search-field'
import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { Icon } from '@/components/ui/icon'
import { TextAction } from '@/components/ui/text-action'
import { useFacilities } from '@/hooks/useFacilities'
import { useFacilityPermissions } from '@/hooks/useFacilityPermissions'
import { useRole } from '@/hooks/useRole'
import { useUsuarios } from '@/hooks/useUsuarios'
import { cn } from '@/lib/utils'
import { FACILITY_TYPE_LABEL } from './types'

function initialsFrom(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '??'
  const last = parts.length > 1 ? parts[parts.length - 1] : ''
  return ((parts[0][0] ?? '') + (last[0] ?? '')).toUpperCase()
}

function PermissionsContent() {
  const navigate = useNavigate()
  const {
    facilities,
    loading: loadingFacilities,
    error: facilitiesError,
    refetch: refetchFacilities,
  } = useFacilities()
  const {
    usuarios,
    loading: loadingUsers,
    error: usersError,
    refetch: refetchUsers,
  } = useUsuarios()
  const {
    permissions,
    loading: loadingPermissions,
    error: permissionsError,
    refetch: refetchPermissions,
    grant,
    revoke,
  } = useFacilityPermissions()

  const [facilityId, setFacilityId] = useState('')
  const [query, setQuery] = useState('')
  const [busyUserId, setBusyUserId] = useState<string | null>(null)
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'error' } | null>(null)

  const showToast = (text: string, kind: 'ok' | 'error' = 'ok') => {
    setToast({ text, kind })
    setTimeout(() => setToast(null), 3000)
  }

  useEffect(() => {
    if (!facilityId && facilities.length > 0) setFacilityId(facilities[0].id)
  }, [facilities, facilityId])

  // Permission rows only carry ids, so the lookup by user is built here.
  const permissionByUser = useMemo(() => {
    const map = new Map<string, string>()
    for (const p of permissions) {
      if (p.facility === facilityId) map.set(p.user, p.id)
    }
    return map
  }, [permissions, facilityId])

  // Who reaches every facility by role. The backend says it on the permission
  // rows (`has_all_access`, `user_role`); an admin with no row at all is known
  // from the users list. Either way there is nothing to give or take away.
  const allAccessUsers = useMemo(() => {
    const ids = new Set<string>()
    for (const u of usuarios) if (u.rol === 'Administrador') ids.add(u._uuid)
    for (const p of permissions) {
      if (p.has_all_access === true || p.user_role === 'admin') ids.add(p.user)
    }
    return ids
  }, [usuarios, permissions])

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return usuarios
    return usuarios.filter((u) =>
      [u.nombre, u.correo].some((v) => (v ?? '').toLowerCase().includes(q)),
    )
  }, [usuarios, query])

  const loading = loadingFacilities || loadingUsers || loadingPermissions
  const error = facilitiesError ?? usersError ?? permissionsError

  const toggleAccess = async (userId: string, userName: string) => {
    // The backend answers 400 to a grant for an admin; the button is not drawn
    // for them, and this keeps any other path from sending it.
    if (allAccessUsers.has(userId)) return
    const existing = permissionByUser.get(userId)
    setBusyUserId(userId)
    try {
      if (existing) {
        await revoke(existing)
        showToast(`Acceso retirado a ${userName}`)
      } else {
        await grant(userId, facilityId)
        showToast(`Acceso otorgado a ${userName}`)
      }
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e), 'error')
    } finally {
      setBusyUserId(null)
    }
  }

  if (loading) return <div className="p-6 text-sm text-muted-foreground">Cargando accesos…</div>
  if (error) {
    return (
      <ErrorScreen
        message={error}
        onRetry={() => {
          refetchFacilities()
          refetchUsers()
          refetchPermissions()
        }}
      />
    )
  }

  const activeFacility = facilities.find((f) => f.id === facilityId)
  // Admins reach every facility by role, so they count on all of them.
  const accessCount = (id: string) =>
    allAccessUsers.size +
    permissions.filter((p) => p.facility === id && !allAccessUsers.has(p.user)).length

  return (
    <div className="p-4 md:p-6 lg:p-8 space-y-4 md:space-y-6">
      <div className="flex flex-col gap-3">
        <TextAction
          className="self-start"
          icon={<Icon name="arrow-left" size={14} />}
          onClick={() => navigate('/sedes')}
        >
          Volver a sedes
        </TextAction>
        <PageHeader
          title="Accesos por sede"
          subtitle="Elige a qué sedes entra cada usuario. Los administradores acceden a todas las sedes, también a las nuevas. El rol (administrador, operario, colaborador) sigue siendo el mismo en todas las sedes y se edita desde Usuarios."
        />
      </div>

      {facilities.length === 0 ? (
        <div className="rounded-xl border border-border bg-white">
          <EmptyState
            icon={<Icon name="building-2" size={22} />}
            action={
              <Button
                variant="primary"
                size="md"
                iconLeft={<Icon name="arrow-right" size={15} />}
                onClick={() => navigate('/sedes')}
              >
                Ir a sedes
              </Button>
            }
          >
            <p className="m-0 text-base font-semibold">Sin sedes</p>
            <p className="m-0">Necesitas al menos una sede registrada para asignar accesos.</p>
          </EmptyState>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Sede">
            {facilities.map((f) => (
              <Chip
                key={f.id}
                active={f.id === facilityId}
                count={accessCount(f.id)}
                onClick={() => setFacilityId(f.id)}
              >
                {f.name} ({FACILITY_TYPE_LABEL[f.type]})
              </Chip>
            ))}
          </div>

          <SearchField
            className="w-full max-md:h-12 max-md:rounded-xl md:max-w-[360px]"
            placeholder="Buscar usuario…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />

          <section className="overflow-hidden rounded-xl border border-border bg-white">
            {activeFacility && (
              <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-4">
                <div className="flex flex-col gap-0.5">
                  <h3 className="m-0 text-base font-semibold">{activeFacility.name}</h3>
                  <span className="text-xs text-muted-foreground">
                    {FACILITY_TYPE_LABEL[activeFacility.type]}
                    {activeFacility.address ? ` · ${activeFacility.address}` : ''}
                  </span>
                </div>
                <Badge tone="info" dot={false}>
                  {accessCount(activeFacility.id)} con acceso
                </Badge>
              </div>
            )}
            {filteredUsers.length === 0 && (
              <EmptyState icon={<Icon name="search" size={22} />}>
                <p className="m-0 text-base font-semibold">Sin usuarios</p>
                <p className="m-0">No hay usuarios que coincidan con la búsqueda.</p>
              </EmptyState>
            )}
            {filteredUsers.map((u) => {
              const permissionId = permissionByUser.get(u._uuid)
              // An admin reaches every facility by role, new ones included: there
              // is nothing to give or take away.
              const isAdminUser = allAccessUsers.has(u._uuid)
              const hasAccess = isAdminUser || permissionId !== undefined
              return (
                <ListRow
                  key={u._uuid}
                  className="last:border-b-0"
                  leading={
                    <Avatar
                      initials={initialsFrom(u.nombre)}
                      tone={hasAccess ? 'brand' : 'light'}
                      shape="round"
                    />
                  }
                  title={u.nombre}
                  meta={`${u.correo} · ${u.rol}`}
                  trailing={
                    isAdminUser ? (
                      <Badge tone="success" dot={false}>
                        Todas las sedes
                      </Badge>
                    ) : (
                      <Button
                        variant={hasAccess ? 'danger' : 'secondary'}
                        size="sm"
                        loading={busyUserId === u._uuid}
                        iconLeft={<Icon name={hasAccess ? 'user-minus' : 'user-plus'} size={14} />}
                        onClick={() => toggleAccess(u._uuid, u.nombre)}
                      >
                        {hasAccess ? 'Quitar acceso' : 'Dar acceso'}
                      </Button>
                    )
                  }
                />
              )
            })}
          </section>
        </>
      )}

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

export function FacilityPermissionsPage() {
  const { isAdmin } = useRole()
  // The endpoint is admin-only (403 for anyone else), so non-admins never see
  // the screen instead of hitting a wall of failed requests.
  if (!isAdmin) return <Navigate to="/sedes" replace />

  return (
    <AppLayout activeNav="facilities">
      <PermissionsContent />
    </AppLayout>
  )
}
