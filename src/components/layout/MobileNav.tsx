import { useEffect, useState } from 'react'
import { ChevronRight, LogOut, Menu, User } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { type ModuleAccess } from '@/hooks/useModuleAccess'
import { UserPhoto } from '@/components/ui/user-photo'
import { getRoleFromToken, getRoleLabel, getVisibleNavGroups } from './navigation'
import { logoutWarning, useNavSession } from './useNavSession'

/** Preferred order for the two tabs that sit after "Inicio"; the first visible ones win. */
const TAB_PRIORITY = ['animales', 'salud', 'cultivos', 'insumos', 'produccion']

/** Event the guided tour uses to open and close the "Más" sheet. */
export const TOUR_MENU_EVENT = 'tc:tour-menu'

export interface MobileNavProps {
  activeNav?: string
  moduleAccess: ModuleAccess
  onProfileClick?: () => void
}

/**
 * The menu below the desktop breakpoint (`lg`): three fixed destinations plus a
 * "Más" sheet with the rest of the modules, the profile and "Cerrar sesión". It
 * is a bar across the bottom of the screen and is not rendered from `lg` up,
 * where `SidebarNav` offers the same items and actions with a side layout.
 *
 * The sheet stays mounted (hidden, not removed) so the guided tour can point at
 * the modules inside it.
 */
export function MobileNav({ activeNav, moduleAccess, onProfileClick }: MobileNavProps) {
  const [moreOpen, setMoreOpen] = useState(false)
  const { me, confirmLogout, cancelLogout, requestLogout, signOut } = useNavSession()

  const role = getRoleFromToken()
  const items = getVisibleNavGroups(moduleAccess, role).flatMap((g) => g.items)
  const dashboard = items.find((i) => i.key === 'dashboard')
  const rest = TAB_PRIORITY.map((k) => items.find((i) => i.key === k)).filter(
    (i): i is NonNullable<typeof i> => Boolean(i),
  )
  const tabs = [dashboard, ...rest.slice(0, 2)].filter((i): i is NonNullable<typeof i> =>
    Boolean(i),
  )
  const tabKeys = new Set(tabs.map((t) => t.key))
  const moreItems = items.filter((i) => !tabKeys.has(i.key))
  const moreActive = moreItems.some((i) => i.key === activeNav)

  useEffect(() => {
    const handler = (e: Event) => setMoreOpen(!!(e as CustomEvent<{ open: boolean }>).detail?.open)
    window.addEventListener(TOUR_MENU_EVENT, handler)
    return () => window.removeEventListener(TOUR_MENU_EVENT, handler)
  }, [])

  const closeSheet = () => {
    setMoreOpen(false)
    cancelLogout()
  }

  const tabClass = (active: boolean) =>
    cn(
      'flex h-[52px] flex-col items-center gap-1 text-[11px] font-semibold cursor-pointer',
      active ? 'text-primary' : 'text-muted-foreground',
    )
  const pillClass = (active: boolean) =>
    cn('flex h-[30px] w-14 items-center justify-center rounded-pill', active && 'bg-primary-50')

  const displayName = me?.full_name?.trim()
  const roleLabel = getRoleLabel(me?.role ?? role)

  return (
    <>
      <nav
        aria-label="Navegación principal"
        data-tour="nav"
        className={cn(
          // Not rendered from `lg` up: the sidebar is the menu there.
          'fixed bottom-0 inset-x-0 z-40 grid grid-cols-4 border-t border-border bg-white px-2.5 pt-2 pb-[max(env(safe-area-inset-bottom),12px)] lg:hidden',
        )}
      >
        {tabs.map((t) => (
          <a key={t.key} href={t.href} className={tabClass(activeNav === t.key)}>
            <span className={pillClass(activeNav === t.key)}>
              <Icon name={t.icon} size={20} strokeWidth={1.75} />
            </span>
            {t.key === 'dashboard' ? 'Inicio' : t.label.replace('Salud Animal', 'Salud')}
          </a>
        ))}
        <button
          type="button"
          data-tour="more"
          onClick={() => setMoreOpen(true)}
          aria-expanded={moreOpen}
          className={tabClass(moreActive || moreOpen)}
        >
          <span className={pillClass(moreActive || moreOpen)}>
            <Menu size={20} strokeWidth={1.75} />
          </span>
          Más
        </button>
      </nav>

      <div
        aria-hidden={!moreOpen}
        className={cn(
          'fixed inset-0 z-[60] flex items-end justify-center transition-[visibility] duration-200 lg:hidden',
          moreOpen ? 'visible' : 'invisible pointer-events-none',
        )}
      >
        <div
          className={cn(
            'absolute inset-0 bg-sidebar/40 transition-opacity duration-200',
            moreOpen ? 'opacity-100' : 'opacity-0',
          )}
          onClick={closeSheet}
        />
        <div
          role="dialog"
          aria-label="Más módulos"
          data-nav-sheet
          className={cn(
            'relative flex max-h-[calc(100dvh-1.5rem)] w-full flex-col gap-3.5 overflow-y-auto rounded-t-3xl bg-white px-4 pt-2.5 pb-[max(env(safe-area-inset-bottom),34px)] transition-transform duration-200 ease-standard',
            'md:max-w-[560px]',
            moreOpen ? 'translate-y-0' : 'translate-y-full',
          )}
        >
          <span className="self-center h-1 w-10 rounded-pill bg-border" />
          <button
            type="button"
            data-tour="perfil"
            onClick={() => {
              closeSheet()
              onProfileClick?.()
            }}
            className="flex items-center gap-3 border-b border-border px-1 pb-3 text-left cursor-pointer"
          >
            {me?.avatar ? (
              <UserPhoto src={me.avatar} name={displayName || '?'} size={44} tone="brand" />
            ) : (
              <span className="flex size-11 shrink-0 items-center justify-center rounded-pill bg-primary text-white">
                <User size={20} strokeWidth={1.75} aria-hidden />
              </span>
            )}
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate text-base font-semibold text-foreground">
                {displayName || 'Mi perfil'}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {roleLabel}
                {me?.farm_name ? ` · ${me.farm_name}` : ''}
              </span>
              <span className="flex items-center gap-1 text-xs font-semibold text-accent">
                Ver y editar perfil
                <ChevronRight size={14} strokeWidth={1.75} />
              </span>
            </span>
          </button>
          <div className="grid grid-cols-4 gap-x-1 gap-y-2">
            {moreItems.map((it) => (
              <a
                key={it.key}
                href={it.href}
                className="flex flex-col items-center gap-1.5 py-2 text-center text-[11px] font-medium text-foreground"
              >
                <span
                  className={cn(
                    'flex size-[52px] items-center justify-center rounded-2xl',
                    activeNav === it.key ? 'bg-primary-50 text-primary' : 'bg-muted text-primary',
                  )}
                >
                  <Icon name={it.icon} size={20} strokeWidth={1.75} />
                </span>
                {it.label}
              </a>
            ))}
          </div>

          {confirmLogout ? (
            <div
              role="alertdialog"
              aria-label="Confirmar cierre de sesión"
              className="flex flex-col gap-3 rounded-2xl border border-border bg-muted px-4 py-3"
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
          ) : (
            <button
              type="button"
              data-tour="logout"
              onClick={requestLogout}
              className="flex h-11 items-center justify-center gap-2 rounded-xl border border-border text-sm font-semibold text-foreground cursor-pointer"
            >
              <LogOut size={18} strokeWidth={1.75} aria-hidden />
              Cerrar sesión
            </button>
          )}
        </div>
      </div>
    </>
  )
}
