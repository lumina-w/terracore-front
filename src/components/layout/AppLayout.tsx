import React, { useState } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Icon } from "@/components/ui/icon";
import { SidebarNav } from "./SidebarNav";
import { ProfileModal } from "@/components/shared/ProfileModal";

export interface AppLayoutProps {
  children: React.ReactNode;
  activeNav?: string;
}

export function AppLayout({
  children,
  activeNav = "dashboard",
}: AppLayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [expanded, setExpanded] = useState(() => {
    if (typeof window === 'undefined') return true
    const saved = localStorage.getItem('tc_sidebar_expanded')
    if (saved !== null) return saved === 'true'
    return window.innerWidth >= 1024
  })
  const toggleExpanded = () => setExpanded(v => {
    const next = !v
    localStorage.setItem('tc_sidebar_expanded', String(next))
    return next
  })

  return (
    <div className="flex h-screen bg-background font-sans overflow-hidden">
      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <SidebarNav
        activeNav={activeNav}
        mobileOpen={mobileOpen}
        onMobileClose={() => setMobileOpen(false)}
        expanded={expanded}
        onToggleExpanded={toggleExpanded}
        onProfileClick={() => setProfileOpen(true)}
      />

      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        <header className="h-14 shrink-0 flex items-center justify-between gap-4 px-4 md:px-6 bg-card border-b border-border">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (window.innerWidth < 768) {
                  setMobileOpen(o => !o)
                } else {
                  toggleExpanded()
                }
              }}
              aria-label="Menú"
              className="flex items-center justify-center w-9 h-9 rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-[120ms] cursor-pointer"
            >
              {(window.innerWidth < 768 ? mobileOpen : expanded)
                ? <PanelLeftClose size={20} strokeWidth={1.75} />
                : <PanelLeftOpen  size={20} strokeWidth={1.75} />}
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

        <main className="flex-1 overflow-y-auto">
          <div className="max-w-7xl mx-auto px-4 md:px-6">{children}</div>
        </main>
      </div>

      {profileOpen && (
        <ProfileModal
          onClose={() => setProfileOpen(false)}
          onSave={() => setProfileOpen(false)}
        />
      )}
    </div>
  );
}
