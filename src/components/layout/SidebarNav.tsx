import { cn } from '@/lib/utils'
import { ModalLayer } from '@/components/molecules/modal-layer'
import { IconButton } from '@/components/ui/icon-button'
import { Icon } from '@/components/ui/icon'
import { Tooltip } from '@/components/ui/info-tip'
import { UserPhoto } from '@/components/ui/user-photo'
import { useMyAvatar } from '@/hooks/useMyAvatar'
import { type ModuleAccess } from '@/hooks/useModuleAccess'
import { decodeRole, getRoleFromToken, getRoleLabel, getVisibleNavGroups } from './navigation'
import { useNavSession } from './useNavSession'
import { LogoutConfirm } from './LogoutConfirm'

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
  const { me, confirmLogout, keepable, pending, cancelLogout, requestLogout, signOut } =
    useNavSession()
  const myAvatar = useMyAvatar(me ? (me.avatar ?? null) : undefined)

  const displayName = me?.full_name || ''
  const displayRole = getRoleLabel(me?.role ?? decodeRole())

  const userRole = getRoleFromToken()

  return (
    <>
      <aside
        data-tour="nav"
        aria-label="Navegación principal"
        className={cn(
          // Hidden below `lg`: the bottom menu is the menu there.
          'hidden lg:flex shrink-0 flex-col bg-sidebar text-white overflow-hidden rounded-2xl lg:m-2',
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
                <Tooltip
                  key={item.key}
                  tip={expanded ? undefined : item.label}
                  side="right"
                  hoverOnly
                  className="w-full"
                >
                  <a
                    href={item.href}
                    className={cn(
                      'flex h-10 w-full items-center rounded-lg text-md',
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
                </Tooltip>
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
                <UserPhoto src={myAvatar} name={displayName || '?'} size={36} tone="brand" />
                <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                  <p className="text-sm font-semibold text-white leading-tight truncate">
                    {displayName || '-'}
                  </p>
                  {me?.position && (
                    <p className="text-[11px] text-accent-500 leading-tight truncate">
                      {me.position
                        .trim()
                        .toLowerCase()
                        .replace(/\b\w/g, (c) => c.toUpperCase())}
                    </p>
                  )}
                  <p className="text-[11px] text-white/60 leading-tight truncate">{displayRole}</p>
                </div>
              </button>
              <IconButton
                variant="inverse"
                data-tour="logout"
                aria-label="Cerrar sesión"
                onClick={requestLogout}
              >
                <Icon name="log-out" size={18} strokeWidth={1.75} />
              </IconButton>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1">
              <Tooltip tip="Mi perfil" side="right" hoverOnly className="w-full">
                <button
                  type="button"
                  onClick={onProfileClick}
                  data-tour="perfil"
                  aria-label="Mi perfil"
                  className="flex w-full justify-center py-1 rounded-lg hover:bg-white/5 transition-colors duration-[120ms] cursor-pointer"
                >
                  <UserPhoto src={myAvatar} name={displayName || '?'} size={36} tone="brand" />
                </button>
              </Tooltip>
              <Tooltip tip="Cerrar sesión" side="right" hoverOnly>
                <IconButton
                  variant="inverse"
                  data-tour="logout"
                  aria-label="Cerrar sesión"
                  onClick={requestLogout}
                >
                  <Icon name="log-out" size={18} strokeWidth={1.75} />
                </IconButton>
              </Tooltip>
            </div>
          )}
        </div>
      </aside>

      {confirmLogout && (
        <ModalLayer className="z-[70] bg-sidebar/40 max-lg:hidden" onBackdropClick={cancelLogout}>
          <div
            role="alertdialog"
            aria-label="Confirmar cierre de sesión"
            className="flex w-full max-w-[420px] flex-col gap-3 rounded-2xl border border-border bg-white px-5 py-4 shadow-xl"
          >
            <LogoutConfirm
              keepable={keepable}
              pending={pending}
              onCancel={cancelLogout}
              onSignOut={signOut}
            />
          </div>
        </ModalLayer>
      )}
    </>
  )
}
