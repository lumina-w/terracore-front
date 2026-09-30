import { useState, useEffect } from 'react'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { Avatar } from '@/components/ui/avatar'
import { useAuth } from '@/context/auth-context'
import { fetchWithAuth } from '@/services/auth'
import { type ModuleAccess } from '@/hooks/useModuleAccess'
import {
  decodeRole,
  getInitials,
  getRoleFromToken,
  getRoleLabel,
  getVisibleNavGroups,
} from './navigation'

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
        'flex flex-col bg-sidebar text-white transition-[width,transform] duration-[180ms] ease-standard overflow-hidden',
        // Mobile: fixed drawer; md+: static in flow
        'fixed inset-y-0 left-0 z-50',
        'md:relative md:inset-auto md:z-auto md:shrink-0',
        // Mobile visibility
        mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0',
        // Width: mobile always w-64 (drawer full); md+ respects expanded (256 / 76 px)
        expanded ? 'w-64' : 'w-64 md:w-[76px] md:min-w-[76px]',
      )}
    >
      {/* Brand */}
      <div className="h-16 flex items-center gap-3 px-[18px] shrink-0">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-[11px] bg-white">
          <img src="/logo.png" alt="TerraCore" className="size-[30px] object-contain" />
        </div>
        <div className={cn('min-w-0 flex flex-col gap-[3px]', !expanded && 'md:hidden')}>
          <p className="text-[15px] font-bold tracking-[-0.01em] text-white leading-none">
            TerraCore
          </p>
          <p className="text-[9px] font-semibold uppercase tracking-[0.12em] text-accent-500 leading-none">
            Campo Inteligente
          </p>
        </div>
      </div>

      {/* Farm */}
      {me?.farm_name && (
        <div
          className={cn(
            'mx-3.5 mt-1 mb-2 flex items-center gap-2.5 rounded-xl border border-white/[.08] bg-white/5 px-3 py-2.5',
            !expanded && 'md:hidden',
          )}
        >
          <span className="flex size-[30px] shrink-0 items-center justify-center rounded-md bg-sidebar-active text-accent-500">
            <Icon name="map-pin" size={16} strokeWidth={1.75} />
          </span>
          <p className="min-w-0 flex-1 truncate text-sm font-semibold text-white">{me.farm_name}</p>
        </div>
      )}

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto overflow-x-hidden pt-2 pb-4 px-3 flex flex-col gap-[18px]">
        {getVisibleNavGroups(moduleAccess, userRole).map((group) => (
          <div key={group.label} className="flex flex-col gap-0.5">
            <p
              className={cn(
                'px-3 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-white/[.42]',
                !expanded && 'md:hidden',
              )}
            >
              {group.label}
            </p>
            {group.items.map((item) => (
              <div key={item.key} className="relative group">
                <a
                  href={item.href}
                  title={item.label}
                  className={cn(
                    'flex h-10 items-center rounded-lg text-md',
                    'transition-[background-color,color] duration-[120ms] ease-standard',
                    // Mobile always full row; md+ collapsed = centered icons
                    expanded ? 'gap-3 px-3' : 'gap-3 px-3 md:justify-center md:px-0 md:gap-0',
                    activeNav === item.key
                      ? 'bg-sidebar-active text-accent-500 font-semibold'
                      : 'text-white/[.68] font-medium hover:text-white',
                  )}
                >
                  <Icon name={item.icon} size={18} strokeWidth={1.75} />
                  <span className={cn('whitespace-nowrap', !expanded && 'md:hidden')}>
                    {item.label}
                  </span>
                </a>
              </div>
            ))}
          </div>
        ))}
      </nav>

      {/* User footer */}
      <div className="shrink-0 border-t border-white/[.06] p-3">
        {/* Avatar-only: shown on md+ when collapsed */}
        <button
          type="button"
          onClick={onProfileClick}
          data-tour="perfil"
          aria-label="Mi perfil"
          className={cn(
            'justify-center py-1 w-full rounded-lg hover:bg-white/5 transition-colors duration-[120ms] cursor-pointer',
            expanded ? 'hidden' : 'hidden md:flex',
          )}
        >
          <Avatar initials={initials} shape="round" tone="brand" />
        </button>
        {/* Full footer: always on mobile; md+ only when expanded */}
        <div className={cn('items-center gap-2.5 w-full', expanded ? 'flex' : 'flex md:hidden')}>
          <button
            type="button"
            onClick={onProfileClick}
            data-tour="perfil"
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer pl-2"
          >
            <Avatar initials={initials} shape="round" tone="brand" />
            <div className="min-w-0 flex-1 flex flex-col gap-0.5">
              <p className="text-sm font-semibold text-white leading-tight truncate">
                {displayName || '—'}
              </p>
              <p className="text-[11px] text-white/60 leading-tight truncate">{displayRole}</p>
              {me?.position && (
                <p className="text-[10px] text-accent-500 leading-tight truncate">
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
            className="flex size-9 shrink-0 items-center justify-center rounded-md text-white/60 hover:bg-white/[.06] hover:text-white transition-colors duration-[120ms] cursor-pointer"
          >
            <Icon name="log-out" size={18} strokeWidth={1.75} />
          </button>
        </div>
      </div>
    </aside>
  )
}
