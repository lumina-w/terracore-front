import React, { useState, useEffect, useMemo } from 'react'
import {
  PanelLeftClose,
  PanelLeftOpen,
  Loader2,
  CloudUpload,
  CloudOff,
  CloudCheck,
  Cloud,
} from 'lucide-react'
import { Icon } from '@/components/ui/icon'
import { SidebarNav } from './SidebarNav'
import { MobileNav } from './MobileNav'
import { ProfileModal } from '@/components/shared/ProfileModal'
import { useBilling } from '@/hooks/useBilling'
import { showsAnimals, showsCrops } from '@/lib/operation'
import { type ModuleAccess } from '@/hooks/useModuleAccess'
import { TrialBanner } from '@/components/shared/TrialBanner'
import { BillingTrialBanner } from '@/components/billing/TrialBanner'
import { BlockedScreen } from '@/components/billing/BlockedScreen'
import { ActivateLicenseModal } from '@/components/shared/ActivateLicenseModal'
import { Button } from '@/components/ui/button'
import { NotificacionesCampana } from '@/components/NotificacionesCampana'
import { FacilitySelector } from './FacilitySelector'
import { cn } from '@/lib/utils'
import { isProfessionalOrEnterprise } from '@/lib/plan'
import { fmtLongDate } from '@/lib/dates'
import { isTrialReadOnly, trialNeedsCard } from '@/lib/trial'
import { useTour } from '@/hooks/useTour'
import { OfflineBanner } from '@/components/shared/OfflineBanner'
import { SyncRejectionsButton } from '@/components/shared/SyncRejections'
import { useSyncContext } from '@/context/SyncContext'

function SyncIndicator() {
  const { isSyncing, pendingCount, isOnline, lastSync } = useSyncContext()

  let icon: React.ReactNode
  let title: string
  let label: string
  let tone: string

  if (isSyncing) {
    icon = <Loader2 size={16} strokeWidth={1.75} className="animate-spin" />
    title = 'Sincronizando...'
    label = 'Sincronizando'
    tone = 'bg-muted border-border text-muted-foreground'
  } else if (!isOnline) {
    icon = <CloudOff size={16} strokeWidth={1.75} />
    title = 'Sin conexión'
    label = 'Sin conexión'
    tone = 'bg-destructive-100 border-destructive-300 text-destructive-900'
  } else if (pendingCount > 0) {
    icon = <CloudUpload size={16} strokeWidth={1.75} />
    title = `${pendingCount} cambio${pendingCount !== 1 ? 's' : ''} pendiente${pendingCount !== 1 ? 's' : ''} de sincronizar`
    label = `${pendingCount > 9 ? '9+' : pendingCount} pendiente${pendingCount !== 1 ? 's' : ''}`
    tone = 'bg-warning-100 border-warning-300 text-warning-foreground'
  } else if (isOnline && lastSync) {
    icon = <CloudCheck size={16} strokeWidth={1.75} />
    title = 'Todo sincronizado'
    label = 'Sincronizado'
    tone = 'bg-success-100 border-success-300 text-success-foreground'
  } else {
    // Nothing synced yet: still render, so the tour can point at the offline mode.
    icon = <Cloud size={16} strokeWidth={1.75} />
    title = 'Disponible sin conexión'
    label = 'Sin conexión'
    tone = 'bg-muted border-border text-muted-foreground'
  }

  return (
    <div
      data-tour="sync"
      className={cn(
        'mx-1 flex h-8 cursor-default items-center gap-1.5 rounded-pill border px-2.5 text-xs font-semibold',
        tone,
      )}
      title={title}
      aria-label={title}
    >
      {icon}
      <span className="hidden lg:inline">{label}</span>
    </div>
  )
}

export interface AppLayoutProps {
  children: React.ReactNode
  activeNav?: string
  fullHeight?: boolean
}

export function AppLayout({
  children,
  activeNav = 'dashboard',
  fullHeight = false,
}: AppLayoutProps) {
  const isAdmin = (() => {
    try {
      const t = localStorage.getItem('tc_access') ?? sessionStorage.getItem('tc_access')
      return t ? JSON.parse(atob(t.split('.')[1])).role === 'admin' : false
    } catch {
      return false
    }
  })()

  const [mobileOpen, setMobileOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'error' } | null>(null)
  const showToast = (text: string, kind: 'ok' | 'error' = 'ok') => {
    setToast({ text, kind })
    setTimeout(() => setToast(null), 3500)
  }

  const { resetAndStart } = useTour()

  useEffect(() => {
    const handler = () => setProfileOpen(true)
    window.addEventListener('tc:open-profile', handler)
    return () => window.removeEventListener('tc:open-profile', handler)
  }, [])

  useEffect(() => {
    const handler = () => resetAndStart()
    window.addEventListener('tc:start-tour', handler)
    return () => window.removeEventListener('tc:start-tour', handler)
  }, [resetAndStart])

  useEffect(() => {
    const handler = (e: Event) => setMobileOpen((e as CustomEvent<{ open: boolean }>).detail.open)
    window.addEventListener('tc:tour-sidebar', handler)
    return () => window.removeEventListener('tc:tour-sidebar', handler)
  }, [])
  const { data: tenantStatus } = useBilling()

  const moduleAccess = useMemo((): ModuleAccess => {
    if (!tenantStatus)
      return {
        animals: true,
        crops: true,
        supplies: true,
        healthAnimals: true,
        production: true,
        dashboard: true,
        tools: true,
        finance: true,
        facilities: true,
        csvImport: true,
        csvExport: true,
      }
    const isProfOrEnterprise = isProfessionalOrEnterprise(tenantStatus.plan)
    return {
      animals: showsAnimals(tenantStatus.operation_type),
      healthAnimals: showsAnimals(tenantStatus.operation_type),
      crops: showsCrops(tenantStatus.operation_type),
      supplies: true,
      production: true,
      dashboard: true,
      tools: isProfOrEnterprise,
      // Kept in sync with useModuleAccess: finance and CSV import are open to
      // every plan, the backend decides what each one actually gets, and the
      // trial grants whatever the plan under trial includes.
      finance: true,
      // Kept in sync with useModuleAccess: Sedes has no plan gate on the
      // backend, so it stays open at every plan. `FACILITY_LIMIT` in
      // lib/plan.ts is what actually varies, on the "Nueva sede" button.
      facilities: true,
      csvImport: true,
      // Export is sold from Profesional up, unlike import. See useModuleAccess.
      csvExport: isProfOrEnterprise,
    }
  }, [tenantStatus])

  const [activateOpen, setActivateOpen] = useState(false)
  const [expanded, setExpanded] = useState(() => {
    if (typeof window === 'undefined') return true
    const saved = localStorage.getItem('tc_sidebar_expanded')
    if (saved !== null) return saved === 'true'
    return window.innerWidth >= 1024
  })
  const toggleExpanded = () =>
    setExpanded((v) => {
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
        moduleAccess={moduleAccess}
      />

      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        <OfflineBanner />
        <header className="h-14 md:h-16 shrink-0 flex items-center justify-between gap-4 pl-3 pr-4 md:pl-4 md:pr-7 bg-card border-b border-border">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (window.innerWidth < 768) {
                  setMobileOpen((o) => !o)
                } else {
                  toggleExpanded()
                }
              }}
              aria-label="Menú"
              data-tour="menu"
              className="flex items-center justify-center size-[38px] rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-[120ms] cursor-pointer"
            >
              {(window.innerWidth < 768 ? mobileOpen : expanded) ? (
                <PanelLeftClose size={20} strokeWidth={1.75} />
              ) : (
                <PanelLeftOpen size={20} strokeWidth={1.75} />
              )}
            </button>
            <p className="text-sm font-semibold text-foreground hidden sm:block">
              Plataforma de gestión agropecuaria
            </p>
          </div>
          <div className="flex items-center gap-1">
            <FacilitySelector className="mr-1" />
            <SyncIndicator />
            <SyncRejectionsButton />
            <button
              type="button"
              aria-label="Iniciar tour"
              onClick={() => window.dispatchEvent(new CustomEvent('tc:start-tour'))}
              className="flex items-center justify-center size-[38px] rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-[120ms] cursor-pointer"
              title="Iniciar tour de la plataforma"
            >
              <Icon name="circle-help" size={18} strokeWidth={1.75} />
            </button>
            <NotificacionesCampana />
          </div>
        </header>

        {isAdmin && tenantStatus && <TrialBanner status={tenantStatus} />}
        {isAdmin &&
          tenantStatus?.is_trial &&
          (tenantStatus.days_remaining ?? 0) <= 7 &&
          !tenantStatus.trial_expired && (
            <BillingTrialBanner daysRemaining={tenantStatus.days_remaining ?? 0} />
          )}

        {isAdmin && tenantStatus?.billing_status === 'past_due' && (
          <div className="shrink-0 flex items-center gap-3 px-4 py-2.5 bg-red-50 border-b border-red-200 text-sm text-red-900">
            <Icon
              name="credit-card"
              size={15}
              strokeWidth={1.75}
              className="shrink-0 text-red-600"
            />
            <span className="flex-1">
              Tu último cobro falló. Tienes acceso de solo lectura hasta que actualices tu tarjeta.
            </span>
            <a href="/suscripcion" className="font-semibold underline underline-offset-2 shrink-0">
              Actualizar tarjeta →
            </a>
          </div>
        )}

        {/* The trial runs from the signup, so the card is not what starts it: it is
            what lets the account continue when it ends. Inside the last 7 days
            BillingTrialBanner above already asks for the card, so this one covers
            the stretch before it (and an older backend that has not dated the
            trial yet). */}
        {isAdmin &&
          trialNeedsCard(tenantStatus) &&
          (!tenantStatus?.is_trial || (tenantStatus.days_remaining ?? 0) > 7) && (
            <div className="shrink-0 flex items-center gap-3 px-4 py-2.5 bg-blue-50 border-b border-blue-200 text-sm text-blue-900">
              <Icon
                name="credit-card"
                size={15}
                strokeWidth={1.75}
                className="shrink-0 text-blue-600"
              />
              <span className="flex-1">
                {tenantStatus?.trial_ends_at
                  ? `Tu prueba gratuita termina el ${fmtLongDate(tenantStatus.trial_ends_at)}. Agrega tu tarjeta para poder continuar cuando termine.`
                  : 'Agrega tu tarjeta para iniciar tu prueba gratuita de 14 días.'}
              </span>
              <a
                href="/suscripcion"
                className="font-semibold underline underline-offset-2 shrink-0"
              >
                Agregar tarjeta →
              </a>
            </div>
          )}

        {isAdmin &&
          tenantStatus &&
          (tenantStatus.billing_status === 'cancelled' || !tenantStatus.active) &&
          !tenantStatus.trial_expired && <BlockedScreen />}

        <main
          className={`flex-1 relative h-full max-md:pb-[88px]${fullHeight ? ' overflow-y-auto lg:overflow-hidden lg:flex lg:flex-col' : ' overflow-y-auto'}`}
        >
          {/* Full-screen only where nothing behind it can be used. A trial that ended
              without a plan leaves the account active and readable (the backend
              answers reads and refuses writes), so it gets the banner above with
              the way to add a card instead of hiding the data. */}
          {isAdmin && tenantStatus?.trial_expired && !isTrialReadOnly(tenantStatus) && (
            <div
              className="fixed inset-0 z-[300] flex items-center justify-center
                            bg-background/95 backdrop-blur-sm"
            >
              <div className="text-center max-w-[400px] px-6">
                <div
                  className="w-16 h-16 rounded-full bg-orange-100 flex items-center
                                justify-center mx-auto mb-4"
                >
                  <Icon name="lock" size={28} className="text-orange-500" />
                </div>
                <h2 className="text-xl font-bold text-foreground mb-2">⏰ TRIAL EXPIRADO</h2>
                <p className="text-sm text-muted-foreground mb-2">
                  Tu trial ha expirado. Compra un plan para continuar usando TerraCore.
                </p>
                <p className="text-sm text-muted-foreground mb-5">
                  Te recomendamos: <strong>PROFESIONAL</strong>
                </p>
                <div className="flex flex-col gap-3">
                  <a
                    href="https://terracoreapp.co/#precios"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Button variant="primary" className="w-full cursor-pointer">
                      Ver planes ($) →
                    </Button>
                  </a>
                  <Button
                    variant="secondary"
                    onClick={() => setActivateOpen(true)}
                    className="cursor-pointer"
                  >
                    Ingresar código de licencia
                  </Button>
                </div>
              </div>
            </div>
          )}
          <div
            key={window.location.pathname}
            className={
              fullHeight
                ? 'max-w-[1600px] w-full mx-auto lg:flex-1 lg:min-h-0 lg:flex lg:flex-col animate-tc-fade-up'
                : 'max-w-[1600px] mx-auto animate-tc-fade-up'
            }
          >
            {children}
          </div>
        </main>
      </div>

      <MobileNav
        activeNav={activeNav}
        moduleAccess={moduleAccess}
        onProfileClick={() => setProfileOpen(true)}
      />

      {profileOpen && (
        <ProfileModal
          onClose={() => setProfileOpen(false)}
          onSave={(msg, kind) => {
            setProfileOpen(false)
            showToast(msg, kind)
          }}
        />
      )}

      {toast && (
        <div className="fixed right-4 top-4 sm:right-6 sm:top-6 z-[200] pointer-events-none">
          <div
            className={cn(
              'flex items-center gap-2.5 px-4 py-3 rounded-md shadow-lg text-sm text-white animate-tc-fade-up',
              toast.kind === 'error' ? 'bg-destructive-900' : 'bg-primary-800',
            )}
          >
            <Icon name={toast.kind === 'error' ? 'triangle-alert' : 'check'} size={16} />
            {toast.text}
          </div>
        </div>
      )}

      {activateOpen && (
        <ActivateLicenseModal
          onClose={() => setActivateOpen(false)}
          onSuccess={() => {
            setActivateOpen(false)
            window.location.reload()
          }}
        />
      )}
    </div>
  )
}
