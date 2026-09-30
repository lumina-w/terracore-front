import { useState, useEffect } from 'react'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { useAuth } from '@/context/auth-context'
import { fetchWithAuth } from '@/services/auth'
import { type ModuleAccess } from '@/hooks/useModuleAccess'

interface NavItem {
  key: string
  label: string
  icon: string
  href: string
}

interface NavGroup {
  label: string
  items: NavItem[]
}

function getRoleFromToken(): string {
  try {
    const token = localStorage.getItem('tc_access') ?? sessionStorage.getItem('tc_access')
    if (!token) return 'readonly'
    const payload = JSON.parse(atob(token.split('.')[1]))
    return payload.role ?? 'readonly'
  } catch {
    return 'readonly'
  }
}

function getRoleLabel(role: string): string {
  if (role === 'admin') return 'Administrador'
  if (role === 'operator') return 'Operario'
  return 'Colaborador'
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  return (
    (parts[0][0] ?? '') + (parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : '')
  ).toUpperCase()
}

function decodeRole(): string {
  try {
    const token = localStorage.getItem('tc_access') ?? sessionStorage.getItem('tc_access')
    if (!token) return 'readonly'
    return JSON.parse(atob(token.split('.')[1])).role ?? 'readonly'
  } catch {
    return 'readonly'
  }
}

const navGroups: NavGroup[] = [
  {
    label: 'General',
    items: [
      {
        key: 'dashboard',
        label: 'Panel Central',
        icon: 'layout-dashboard',
        href: '/panel',
      },
    ],
  },
  {
    label: 'Inventario',
    items: [
      { key: 'animales', label: 'Animales', icon: 'beef', href: '/animales' },
      { key: 'cultivos', label: 'Cultivos', icon: 'sprout', href: '/cultivos' },
      { key: 'insumos', label: 'Insumos', icon: 'package', href: '/insumos' },
      {
        key: 'herramientas',
        label: 'Herramientas',
        icon: 'wrench',
        href: '/herramientas',
      },
    ],
  },
  {
    label: 'Operaciones',
    items: [
      {
        key: 'produccion',
        label: 'Producción',
        icon: 'trending-up',
        href: '/produccion',
      },
      {
        key: 'salud',
        label: 'Salud Animal',
        icon: 'stethoscope',
        href: '/salud-animal',
      },
    ],
  },
  {
    label: 'Administración',
    items: [
      { key: 'usuarios', label: 'Usuarios', icon: 'users', href: '/usuarios' },
      { key: 'facilities', label: 'Sedes', icon: 'map-pin', href: '/sedes' },
      { key: 'finance', label: 'Finanzas', icon: 'dollar-sign', href: '/finanzas' },
      { key: 'billing', label: 'Suscripción', icon: 'credit-card', href: '/suscripcion' },
    ],
  },
]

export interface SidebarNavProps {
  activeNav?: string
  mobileOpen?: boolean
  onMobileClose?: () => void
  expanded?: boolean
  onToggleExpanded?: () => void
  onProfileClick?: () => void
  moduleAccess: ModuleAccess
}

export function SidebarNav({
  activeNav = 'dashboard',
  mobileOpen = false,
  onMobileClose: _onMobileClose,
  expanded = true,
  onProfileClick,
  moduleAccess,
}: SidebarNavProps) {
  const [me, setMe] = useState<{
    full_name: string
    role: string
    farm_name?: string
    position?: string
  } | null>(null)

  const fetchMe = () => {
    fetchWithAuth('/api/v1/auth/users/me/')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setMe(data)
      })
      .catch(() => {})
  }

  useEffect(() => {
    fetchMe()
    window.addEventListener('tc:profile-updated', fetchMe)
    return () => window.removeEventListener('tc:profile-updated', fetchMe)
  }, [])

  const displayName = me?.full_name || ''
  const displayRole = getRoleLabel(me?.role ?? decodeRole())
  const initials = displayName ? getInitials(displayName) : '?'

  const userRole = getRoleFromToken()
  const { logout } = useAuth()
  async function handleLogout() {
    // `logout()` of the auth context already does everything: it asks the server
    // to invalidate the refresh token, clears the tokens and the offline data,
    // and resets the session in memory. Calling `logoutUser()` first ran all of
    // that twice.
    try {
      await logout()
    } catch (err) {
      console.error('[TerraCore] could not sign out cleanly:', err)
    } finally {
      window.location.href = '/ingresar'
    }
  }

  return (
    <aside
      className={cn(
        'flex flex-col bg-sidebar transition-all duration-200 overflow-hidden',
        // Mobile: fixed drawer; md+: static in flow
        'fixed inset-y-0 left-0 z-50',
        'md:relative md:inset-auto md:z-auto md:shrink-0',
        // Mobile visibility
        mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0',
        // Width: mobile always w-60 (drawer full); md+ respects expanded
        expanded ? 'w-60' : 'w-60 md:w-16 md:min-w-[64px]',
      )}
    >
      {/* Brand */}
      <div className="h-14 flex items-center gap-3 px-4 border-b border-white/[.06] shrink-0">
        <img src="/logo.png" alt="TerraCore" className="h-8 w-auto shrink-0" />
        <div className={cn('min-w-0 flex-1', !expanded && 'md:hidden')}>
          <p className="text-sm font-semibold text-sidebar-foreground leading-none mb-[3px]">
            TerraCore
          </p>
          <p className="text-[10px] font-medium uppercase tracking-[0.06em] text-sidebar-accent leading-none">
            Campo Inteligente
          </p>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto overflow-x-hidden py-4 px-2 space-y-4">
        {navGroups.map((group) => {
          const visibleItems = group.items.filter((item) => {
            if (
              ['usuarios', 'facilities', 'finance', 'billing'].includes(item.key) &&
              userRole !== 'admin'
            )
              return false
            // Operation-type axis: these three disappear for a tenant that does
            // not produce that half, at any plan level.
            if (item.key === 'animales' && !moduleAccess.animals) return false
            if (item.key === 'salud' && !moduleAccess.healthAnimals) return false
            if (item.key === 'cultivos' && !moduleAccess.crops) return false
            if (item.key === 'herramientas' && !moduleAccess.tools) return false
            if (item.key === 'finance' && !moduleAccess.finance) return false
            if (item.key === 'facilities' && !moduleAccess.facilities) return false
            return true
          })
          if (visibleItems.length === 0) return null
          return (
            <div key={group.label}>
              <p
                className={cn(
                  'px-3 mb-1.5 text-[10.5px] font-medium uppercase tracking-[0.06em] text-white/45',
                  !expanded && 'md:hidden',
                )}
              >
                {group.label}
              </p>
              <div className="space-y-0.5">
                {visibleItems.map((item) => (
                  <div key={item.key} className="relative group">
                    <a
                      href={item.href}
                      className={cn(
                        'flex items-center rounded-md text-sm py-[9px]',
                        'transition-[background-color,color] duration-[120ms] ease-[cubic-bezier(0.2,0,0.1,1)]',
                        // Mobile always full row; md+ collapsed = centered icons
                        expanded
                          ? 'gap-[10px] px-3'
                          : 'gap-[10px] px-3 md:justify-center md:px-0 md:gap-0',
                        activeNav === item.key
                          ? 'bg-sidebar-active text-sidebar-accent font-semibold'
                          : 'text-sidebar-muted font-medium hover:bg-white/5 hover:text-sidebar-foreground',
                      )}
                    >
                      <Icon name={item.icon} size={16} strokeWidth={1.75} />
                      <span className={cn(!expanded && 'md:hidden')}>{item.label}</span>
                      {!expanded && (
                        <span className="pointer-events-none absolute left-full ml-2 top-1/2 -translate-y-1/2 z-50 bg-primary-900 text-white text-xs px-2 py-1 rounded whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-[120ms] hidden md:block">
                          {item.label}
                        </span>
                      )}
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )
        })}
      </nav>

      {/* User footer */}
      <div className="shrink-0 border-t border-white/[.06] px-3 py-3">
        {/* Avatar-only: shown on md+ when collapsed */}
        <button
          type="button"
          onClick={onProfileClick}
          data-tour="perfil"
          className={cn(
            'justify-center py-1.5 w-full hover:bg-white/5 rounded-md transition-colors duration-[120ms] cursor-pointer',
            expanded ? 'hidden' : 'hidden md:flex',
          )}
        >
          <div className="w-8 h-8 rounded-full bg-primary-600 flex items-center justify-center">
            <span className="text-xs font-semibold text-white leading-none">{initials}</span>
          </div>
        </button>
        {me?.farm_name && (
          <p
            className={cn(
              'px-3 mb-2 text-[12px] font-bold uppercase tracking-[0.1em] text-sidebar-accent',
              !expanded && 'md:hidden',
            )}
          >
            {me.farm_name}
          </p>
        )}
        {/* Full footer: always on mobile; md+ only when expanded */}
        <div
          className={cn(
            'items-center gap-2.5 px-2 py-1.5 w-full rounded-md hover:bg-white/5 transition-colors duration-[120ms]',
            expanded ? 'flex' : 'flex md:hidden',
          )}
        >
          <button
            type="button"
            onClick={onProfileClick}
            data-tour="perfil"
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
          >
            <div className="w-8 h-8 rounded-full bg-primary-600 flex items-center justify-center shrink-0">
              <span className="text-xs font-semibold text-white leading-none">{initials}</span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-sidebar-foreground leading-none mb-[3px] truncate">
                {displayName || '—'}
              </p>
              <p className="text-xs text-sidebar-muted leading-none truncate">{displayRole}</p>
              {me?.position && (
                <p className="text-[10px] text-sidebar-accent leading-none truncate mt-[2px]">
                  {me.position
                    .trim()
                    .toLowerCase()
                    .replace(/\b\w/g, (c) => c.toUpperCase())}
                </p>
              )}
            </div>
          </button>
          <button
            type="button"
            aria-label="Cerrar sesión"
            onClick={handleLogout}
            className="text-sidebar-muted hover:text-sidebar-foreground transition-colors duration-[120ms] cursor-pointer shrink-0"
          >
            <Icon name="log-out" size={15} strokeWidth={1.75} />
          </button>
        </div>
      </div>
    </aside>
  )
}
