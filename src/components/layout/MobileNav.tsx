import { useState } from 'react'
import { ChevronRight, Menu, User } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { type ModuleAccess } from '@/hooks/useModuleAccess'
import { getRoleFromToken, getVisibleNavGroups } from './navigation'

/** Preferred order for the two tabs that sit after "Inicio"; the first visible ones win. */
const TAB_PRIORITY = ['animales', 'salud', 'cultivos', 'insumos', 'produccion']

export interface MobileNavProps {
  activeNav?: string
  moduleAccess: ModuleAccess
  onProfileClick?: () => void
}

/**
 * Bottom bar for mobile and portrait tablet: three fixed destinations plus a
 * "Más" sheet with the rest of the modules. Same links and visibility rules as
 * the sidebar, so it never offers a module the sidebar would hide.
 */
export function MobileNav({ activeNav, moduleAccess, onProfileClick }: MobileNavProps) {
  const [moreOpen, setMoreOpen] = useState(false)
  const items = getVisibleNavGroups(moduleAccess, getRoleFromToken()).flatMap((g) => g.items)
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

  const tabClass = (active: boolean) =>
    cn(
      'flex h-[52px] flex-col items-center gap-1 text-[11px] font-semibold cursor-pointer',
      active ? 'text-primary' : 'text-muted-foreground',
    )
  const pillClass = (active: boolean) =>
    cn('flex h-[30px] w-14 items-center justify-center rounded-pill', active && 'bg-primary-50')

  return (
    <>
      <nav
        aria-label="Navegación principal"
        className="md:hidden fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-border bg-white px-2.5 pt-2 pb-[max(env(safe-area-inset-bottom),12px)]"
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

      {moreOpen && (
        <div className="md:hidden fixed inset-0 z-[60]">
          <div className="absolute inset-0 bg-sidebar/40" onClick={() => setMoreOpen(false)} />
          <div
            role="dialog"
            aria-label="Más módulos"
            className="absolute inset-x-0 bottom-0 flex flex-col gap-3.5 rounded-t-3xl bg-white px-4 pt-2.5 pb-[max(env(safe-area-inset-bottom),34px)] animate-tc-fade-up"
          >
            <span className="self-center h-1 w-10 rounded-pill bg-border" />
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false)
                onProfileClick?.()
              }}
              className="flex items-center gap-3 border-b border-border px-1 pb-3 text-left cursor-pointer"
            >
              <span className="flex size-11 shrink-0 items-center justify-center rounded-pill bg-primary text-white">
                <User size={20} strokeWidth={1.75} aria-hidden />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-base font-semibold text-foreground">Mi perfil</span>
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
                  className="flex flex-col items-center gap-1.5 py-2 text-[11px] font-medium text-foreground"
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
          </div>
        </div>
      )}
    </>
  )
}
