import { useEffect, useMemo, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { AppLayout } from '@/components/layout/AppLayout'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Input } from '@/components/ui/input'
import { useFacilities } from '@/hooks/useFacilities'
import { useFacilityPermissions } from '@/hooks/useFacilityPermissions'
import { useRole } from '@/hooks/useRole'
import { useUsuarios } from '@/hooks/useUsuarios'
import { cn } from '@/lib/utils'
import { FACILITY_TYPE_LABEL } from './types'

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

  return (
    <div className="p-4 md:p-6 lg:p-8 space-y-4 md:space-y-6">
      <div>
        <button
          onClick={() => navigate('/sedes')}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors duration-[120ms] cursor-pointer mb-2"
        >
          <Icon name="arrow-left" size={14} /> Volver a sedes
        </button>
        <h1 className="text-2xl font-bold text-foreground tracking-tight">Accesos por sede</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Elige a qué sedes entra cada usuario. El rol (administrador, operario, colaborador) sigue
          siendo el mismo en todas las sedes y se edita desde Usuarios.
        </p>
      </div>

      {facilities.length === 0 ? (
        <div className="bg-card border border-border rounded-lg py-16 px-5 text-center">
          <p className="text-base font-semibold text-muted-foreground mb-1">Sin sedes</p>
          <p className="text-sm text-muted-foreground mb-4">
            Necesitás al menos una sede registrada para asignar accesos.
          </p>
          <Button variant="primary" size="md" onClick={() => navigate('/sedes')}>
            Ir a sedes
          </Button>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-2 min-[900px]:flex-row min-[900px]:items-center min-[900px]:justify-between w-full">
            <div className="w-full min-[900px]:w-[320px]">
              <label htmlFor="facility-picker" className="sr-only">
                Sede
              </label>
              <select
                id="facility-picker"
                value={facilityId}
                onChange={(e) => setFacilityId(e.target.value)}
                className="w-full h-9 pl-3 pr-8 border border-border rounded-lg text-sm text-foreground bg-card cursor-pointer focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring"
              >
                {facilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({FACILITY_TYPE_LABEL[f.type]})
                  </option>
                ))}
              </select>
            </div>
            <div className="w-full min-[900px]:max-w-[360px]">
              <Input
                iconLeft={<Icon name="search" size={16} />}
                placeholder="Buscar usuario…"
                value={query}
                onChange={(e) => setQuery((e.target as HTMLInputElement).value)}
              />
            </div>
          </div>

          <div className="bg-card border border-border rounded-lg shadow-xs overflow-hidden">
            {filteredUsers.length === 0 && (
              <div className="py-16 px-5 text-center text-sm text-muted-foreground">
                <p className="text-base font-semibold text-muted-foreground mb-1">Sin usuarios</p>
                <p>No hay usuarios que coincidan con la búsqueda.</p>
              </div>
            )}
            {filteredUsers.map((u) => {
              const permissionId = permissionByUser.get(u._uuid)
              const hasAccess = permissionId !== undefined
              return (
                <div
                  key={u._uuid}
                  className="flex items-center justify-between gap-4 px-4 py-3.5 border-b border-border last:border-0"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground truncate">{u.nombre}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {u.correo} · {u.rol}
                    </p>
                  </div>
                  <Button
                    variant={hasAccess ? 'danger' : 'secondary'}
                    size="sm"
                    loading={busyUserId === u._uuid}
                    iconLeft={<Icon name={hasAccess ? 'user-minus' : 'user-plus'} size={14} />}
                    onClick={() => toggleAccess(u._uuid, u.nombre)}
                  >
                    {hasAccess ? 'Quitar acceso' : 'Dar acceso'}
                  </Button>
                </div>
              )
            })}
          </div>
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
