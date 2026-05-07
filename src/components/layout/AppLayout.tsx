import React, { useState } from 'react'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'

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

const navGroups: NavGroup[] = [
  {
    label: 'General',
    items: [
      { key: 'dashboard', label: 'Dashboard', icon: 'layout-dashboard', href: '/dashboard' },
    ],
  },
  {
    label: 'Inventario',
    items: [
      { key: 'animales',     label: 'Animales',     icon: 'beef',    href: '/animales' },
      { key: 'insumos',      label: 'Insumos',      icon: 'package', href: '/insumos' },
      { key: 'herramientas', label: 'Herramientas', icon: 'wrench',  href: '/herramientas' },
    ],
  },
  {
    label: 'Operaciones',
    items: [
      { key: 'produccion', label: 'Producción',   icon: 'trending-up', href: '/produccion' },
      { key: 'salud',      label: 'Salud Animal', icon: 'stethoscope', href: '/salud' },
    ],
  },
]

export interface AppLayoutProps {
  children: React.ReactNode
  activeNav?: string
}

function SidebarItem({ item, active, collapsed }: { item: NavItem; active: boolean; collapsed: boolean }) {
  return (
    <a
      href={item.href}
      title={collapsed ? item.label : undefined}
      className={cn(
        'flex items-center rounded-md text-sm',
        'transition-[background-color,color] duration-[120ms] ease-[cubic-bezier(0.2,0,0.1,1)]',
        collapsed ? 'justify-center p-[9px]' : 'gap-[10px] py-[9px] px-3',
        active
          ? 'bg-sidebar-active text-sidebar-accent font-semibold'
          : 'text-sidebar-muted font-medium hover:bg-white/5 hover:text-sidebar-foreground',
      )}
    >
      <Icon name={item.icon} size={16} strokeWidth={1.75} />
      {!collapsed && <span>{item.label}</span>}
    </a>
  )
}

interface SidebarPanelProps {
  activeNav: string
  collapsed: boolean
  onToggleCollapse?: () => void
  onClose?: () => void
  isMobile?: boolean
}

function SidebarPanel({ activeNav, collapsed, onToggleCollapse, onClose, isMobile }: SidebarPanelProps) {
  const showLabels = isMobile || !collapsed

  return (
    <>
      {/* Brand */}
      <div className="h-14 flex items-center gap-3 px-4 border-b border-white/[.06] shrink-0">
        <img src="/logo.png" alt="TerraCore" className="h-8 w-auto shrink-0" />
        {showLabels && (
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-sidebar-foreground leading-none mb-[3px]">
              TerraCore
            </p>
            <p className="text-[10px] font-medium uppercase tracking-[0.06em] text-white/45 leading-none">
              Campo Inteligente
            </p>
          </div>
        )}
        {onClose && (
          <button
            onClick={onClose}
            aria-label="Cerrar menú"
            className="ml-auto text-sidebar-muted hover:text-sidebar-foreground transition-colors duration-[120ms] cursor-pointer shrink-0"
          >
            <Icon name="x" size={16} />
          </button>
        )}
      </div>

      {/* Navigation groups */}
      <nav className="flex-1 overflow-y-auto py-4 px-2 space-y-4">
        {navGroups.map((group) => (
          <div key={group.label}>
            {showLabels && (
              <p className="px-3 mb-1.5 text-[10.5px] font-medium uppercase tracking-[0.06em] text-white/45">
                {group.label}
              </p>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <SidebarItem
                  key={item.key}
                  item={item}
                  active={activeNav === item.key}
                  collapsed={!showLabels}
                />
              ))}
            </div>
          </div>
        ))}
      </nav>

      {/* Collapse toggle (desktop only) */}
      {!isMobile && onToggleCollapse && (
        <div className={cn('flex px-2 pb-1', collapsed ? 'justify-center' : 'justify-end')}>
          <button
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expandir sidebar' : 'Colapsar sidebar'}
            className="w-7 h-7 rounded-md flex items-center justify-center text-sidebar-muted hover:bg-white/10 hover:text-sidebar-foreground transition-colors duration-[120ms] cursor-pointer"
          >
            <Icon name={collapsed ? 'chevron-right' : 'chevron-left'} size={14} />
          </button>
        </div>
      )}

      {/* User footer */}
      <div className="shrink-0 border-t border-white/[.06] px-3 py-3">
        <div className={cn(
          'flex items-center gap-2.5 px-2 py-1.5',
          !showLabels && 'justify-center px-0',
        )}>
          <div className="w-8 h-8 rounded-full bg-primary-600 flex items-center justify-center shrink-0">
            <span className="text-xs font-semibold text-white leading-none">VR</span>
          </div>
          {showLabels && (
            <>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-sidebar-foreground leading-none mb-[3px] truncate">
                  Valentina Ramírez
                </p>
                <p className="text-xs text-sidebar-muted leading-none truncate">Administrador</p>
              </div>
              <button
                type="button"
                aria-label="Cerrar sesión"
                className="text-sidebar-muted hover:text-sidebar-foreground transition-colors duration-[120ms] cursor-pointer shrink-0"
              >
                <Icon name="log-out" size={15} strokeWidth={1.75} />
              </button>
            </>
          )}
        </div>
      </div>
    </>
  )
}

export function AppLayout({ children, activeNav = 'dashboard' }: AppLayoutProps) {
  const [collapsed, setCollapsed]   = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)

  return (
    <div className="flex h-screen bg-background font-sans overflow-hidden">

      {/* Desktop sidebar */}
      <aside className={cn(
        'hidden md:flex shrink-0 flex-col bg-sidebar overflow-hidden',
        'transition-[width] duration-200 ease-[cubic-bezier(0.2,0,0.1,1)]',
        collapsed ? 'w-[68px]' : 'w-60',
      )}>
        <SidebarPanel
          activeNav={activeNav}
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed(c => !c)}
        />
      </aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="md:hidden">
          <div
            className="fixed inset-0 z-40 bg-black/50"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 z-50 w-64 flex flex-col bg-sidebar animate-tc-fade-up">
            <SidebarPanel
              activeNav={activeNav}
              collapsed={false}
              isMobile
              onClose={() => setDrawerOpen(false)}
            />
          </aside>
        </div>
      )}

      {/* Main column */}
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">

        {/* Topbar */}
        <header className="h-14 shrink-0 flex items-center justify-between gap-4 px-4 md:px-6 bg-card border-b border-border">
          <div className="flex items-center gap-2">
            {/* Hamburger — mobile only */}
            <button
              type="button"
              aria-label="Abrir menú"
              onClick={() => setDrawerOpen(true)}
              className="md:hidden flex items-center justify-center w-9 h-9 rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-[120ms] cursor-pointer"
            >
              <Icon name="menu" size={18} strokeWidth={1.75} />
            </button>
            <p className="text-sm font-medium text-muted-foreground hidden sm:block">
              Plataforma de gestión agropecuaria
            </p>
          </div>
          <button
            type="button"
            aria-label="Notificaciones"
            className="relative flex items-center justify-center w-9 h-9 rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-[120ms] cursor-pointer"
          >
            <Icon name="bell" size={18} strokeWidth={1.75} />
            <span className="absolute top-2 right-2 w-1.5 h-1.5 rounded-full bg-accent" />
          </button>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-y-auto">
          {children}
        </main>
      </div>
    </div>
  )
}
