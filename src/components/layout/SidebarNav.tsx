import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { Avatar } from '@/components/ui/avatar'
import { type ModuleAccess } from '@/hooks/useModuleAccess'
import {
  decodeRole,
  getInitials,
  getRoleFromToken,
  getRoleLabel,
  getVisibleNavGroups,
} from './navigation'
import { logoutWarning, useNavSession } from './useNavSession'

/**
 * The menu from the desktop breakpoint (`lg`) up: the same items and actions as
 * `MobileNav` (same source, `navigation.ts`, same gating, profile and "Cerrar
 * sesión"), laid out as a side panel. Below `lg` it is not rendered and the
 * bottom menu takes over.
 */
export interface SidebarNavProps {
  activeNav?: string
  expanded?: boolean
  onProfileClick?: () => void
  moduleAccess: ModuleAccess
}

export function SidebarNav({
  activeNav = 'dashboard',
  expanded = true,
  onProfileClick,
  moduleAccess,
}: SidebarNavProps) {
  const { me, confirmLogout, cancelLogout, requestLogout, signOut } = useNavSession()

  const displayName = me?.full_name || ''
  const displayRole = getRoleLabel(me?.role ?? decodeRole())
  const initials = displayName ? getInitials(displayName) : '?'

  const userRole = getRoleFromToken()

  return (
    <>
      <aside
        data-tour="nav"
        aria-label="Navegación principal"
        className={cn(
          // Hidden below `lg`: the bottom menu is the menu there.
          'hidden lg:flex shrink-0 flex-col bg-sidebar text-white overflow-hidden',
          'transition-[width] duration-[180ms] ease-standard',
          expanded ? 'w-64' : 'w-[76px] min-w-[76px]',
        )}
      >
        {/* Brand */}
        <div className="h-16 flex items-center gap-3 px-[18px] shrink-0">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-[11px] bg-white">
            <img src="/logo.png" alt="TerraCore" className="size-[30px] object-contain" />
          </div>
          <div className={cn('min-w-0 flex flex-col gap-[3px]', !expanded && 'hidden')}>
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
              !expanded && 'hidden',
            )}
          >
            <span className="flex size-[30px] shrink-0 items-center justify-center rounded-md bg-sidebar-active text-accent-500">
              <Icon name="map-pin" size={16} strokeWidth={1.75} />
            </span>
            <p className="min-w-0 flex-1 truncate text-sm font-semibold text-white">
              {me.farm_name}
            </p>
          </div>
        )}

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto overflow-x-hidden pt-2 pb-4 px-3 flex flex-col gap-[18px]">
          {getVisibleNavGroups(moduleAccess, userRole).map((group) => (
            <div key={group.label} className="flex flex-col gap-0.5">
              <p
                className={cn(
                  'px-3 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-white/[.42]',
                  !expanded && 'hidden',
                )}
              >
                {group.label}
              </p>
              {group.items.map((item) => (
                <a
                  key={item.key}
                  href={item.href}
                  title={item.label}
                  className={cn(
                    'flex h-10 items-center rounded-lg text-md',
                    'transition-[background-color,color] duration-[120ms] ease-standard',
                    expanded ? 'gap-3 px-3' : 'justify-center',
                    activeNav === item.key
                      ? 'bg-sidebar-active text-accent-500 font-semibold'
                      : 'text-white/[.68] font-medium hover:text-white',
                  )}
                >
                  <Icon name={item.icon} size={18} strokeWidth={1.75} />
                  <span className={cn('whitespace-nowrap', !expanded && 'hidden')}>
                    {item.label}
                  </span>
                </a>
              ))}
            </div>
          ))}
        </nav>

        {/* User footer */}
        <div className="shrink-0 border-t border-white/[.06] p-3">
          {expanded ? (
            <div className="flex w-full items-center gap-2.5">
              <button
                type="button"
                onClick={onProfileClick}
                data-tour="perfil"
                className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer pl-2"
              >
                <Avatar initials={initials} shape="round" tone="brand" />
                <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                  <p className="text-sm font-semibold text-white leading-tight truncate">
                    {displayName || '-'}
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
              <LogoutButton onClick={requestLogout} />
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1">
              <button
                type="button"
                onClick={onProfileClick}
                data-tour="perfil"
                aria-label="Mi perfil"
                className="flex w-full justify-center py-1 rounded-lg hover:bg-white/5 transition-colors duration-[120ms] cursor-pointer"
              >
                <Avatar initials={initials} shape="round" tone="brand" />
              </button>
              <LogoutButton onClick={requestLogout} />
            </div>
          )}
        </div>
      </aside>

      {confirmLogout && (
        <div className="fixed inset-0 z-[70] hidden items-center justify-center lg:flex">
          <div className="absolute inset-0 bg-sidebar/40" onClick={cancelLogout} />
          <div
            role="alertdialog"
            aria-label="Confirmar cierre de sesión"
            className="relative flex w-full max-w-[420px] flex-col gap-3 rounded-2xl border border-border bg-white px-5 py-4 shadow-xl"
          >
            <p className="text-sm text-foreground">{logoutWarning()}</p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={cancelLogout}
                className="flex h-10 flex-1 items-center justify-center rounded-lg border border-border bg-white text-sm font-semibold text-foreground cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={signOut}
                className="flex h-10 flex-1 items-center justify-center rounded-lg bg-destructive-900 text-sm font-semibold text-white cursor-pointer"
              >
                Cerrar sesión
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

function LogoutButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      data-tour="logout"
      aria-label="Cerrar sesión"
      title="Cerrar sesión"
      onClick={onClick}
      className="flex size-9 shrink-0 items-center justify-center rounded-md text-white/60 hover:bg-white/[.06] hover:text-white transition-colors duration-[120ms] cursor-pointer"
    >
      <Icon name="log-out" size={18} strokeWidth={1.75} />
    </button>
  )
}
