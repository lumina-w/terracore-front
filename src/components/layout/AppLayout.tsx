import React, { useState, useEffect, useMemo } from 'react'
import {
  PanelLeftClose,
  PanelLeftOpen,
  Loader2,
  CloudUpload,
  CloudOff,
  CloudCheck,
  CloudAlert,
  Cloud,
} from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { Icon } from '@/components/ui/icon'
import { SidebarNav } from './SidebarNav'
import { MobileNav } from './MobileNav'
import { ProfileModal } from '@/components/shared/ProfileModal'
import { FacilityRequiredModal } from '@/components/shared/FacilityRequiredModal'
import { FacilityLockTooltip } from '@/components/shared/FacilityLockTooltip'
import { useBilling } from '@/hooks/useBilling'
import { computeModuleAccess } from '@/hooks/useModuleAccess'
import { TrialBanner } from '@/components/shared/TrialBanner'
import { BillingTrialBanner } from '@/components/billing/TrialBanner'
import { BlockedScreen } from '@/components/billing/BlockedScreen'
import { ActivateLicenseModal } from '@/components/shared/ActivateLicenseModal'
import { Button } from '@/components/ui/button'
import { NotificacionesCampana } from '@/components/NotificacionesCampana'
import { FacilitySelector } from './FacilitySelector'
import { cn } from '@/lib/utils'
import { fmtLongDate } from '@/lib/dates'
import { isTrialReadOnly, trialNeedsCard } from '@/lib/trial'
import { useTour } from '@/hooks/useTour'
import { OfflineBanner } from '@/components/shared/OfflineBanner'
import { SyncRejectionsButton } from '@/components/shared/SyncRejections'
import { useSyncContext } from '@/context/SyncContext'

function SyncIndicator() {
  const { isSyncing, pendingCount, isOnline, lastSync, lastError, readOnly, sync } =
    useSyncContext()

  let icon: React.ReactNode
  let title: string
  let label: string
  let tone: string
  const plural = pendingCount !== 1 ? 's' : ''

  if (isOnline && !isSyncing && lastError) {
    // The error text is internal ("push failed: 500"): the pill says what it
    // means for the user and offers the retry, which a minute-long wait hides.
    title =
      pendingCount > 0
        ? `No se pudo sincronizar. Tus ${pendingCount} cambio${plural} siguen guardados en este dispositivo. Toca para reintentar.`
        : 'No se pudo sincronizar con el servidor. Toca para reintentar.'
    return (
      <Button
        variant="danger"
        size="sm"
        data-tour="sync"
        className="mx-1 rounded-pill px-2.5 text-xs"
        iconLeft={<CloudAlert size={16} strokeWidth={1.75} />}
        title={title}
        aria-label={title}
        onClick={() => void sync()}
      >
        <span className="hidden lg:inline">Error al sincronizar</span>
      </Button>
    )
  }

  if (isSyncing) {
    icon = <Loader2 size={16} strokeWidth={1.75} className="animate-spin" />
    title = 'Sincronizando...'
    label = 'Sincronizando'
    tone = 'bg-muted border-border text-muted-foreground'
  } else if (!isOnline) {
    icon = <CloudOff size={16} strokeWidth={1.75} />
    title =
      pendingCount > 0
        ? `Sin conexión. ${pendingCount} cambio${pendingCount !== 1 ? 's' : ''} por sincronizar al volver la señal`
        : 'Sin conexión'
    label =
      pendingCount > 0 ? `Sin conexión · ${pendingCount > 9 ? '9+' : pendingCount}` : 'Sin conexión'
    tone = 'bg-destructive-100 border-destructive-300 text-destructive-900'
  } else if (pendingCount > 0 && readOnly) {
    icon = <CloudAlert size={16} strokeWidth={1.75} />
    title = `Tu cuenta está en solo lectura: ${pendingCount} cambio${plural} en espera. Se envían cuando actualices tu método de pago.`
    label = `${pendingCount > 9 ? '9+' : pendingCount} en espera`
    tone = 'bg-warning-100 border-warning-300 text-warning-foreground'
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

  // The full-screen blocks step aside on the subscription screen: it is the one
  // place an admin of a paused or inactive account can update the card.
  const { pathname } = useLocation()
  const onSubscription = pathname === '/suscripcion' || pathname.startsWith('/suscripcion/')

  const { data: tenantStatus } = useBilling()

  // The same rule the route guards use (`useModuleAccess`), so the menu and the
  // routes cannot disagree. Offline it reads the last known plan.
  const moduleAccess = useMemo(() => computeModuleAccess(tenantStatus), [tenantStatus])

  const [activateOpen, setActivateOpen] = useState(false)

  // Desktop only: collapse the sidebar to icons. Below `lg` the bottom menu is used.
  const [expanded, setExpanded] = useState(() => {
    try {
      return localStorage.getItem('tc_sidebar_expanded') !== 'false'
    } catch {
      return true
    }
  })
  const toggleExpanded = () =>
    setExpanded((v) => {
      const next = !v
      try {
        localStorage.setItem('tc_sidebar_expanded', String(next))
      } catch {
        // Not persisted: the choice only lasts this visit.
      }
      return next
    })

  return (
    <div className="flex h-screen bg-background font-sans overflow-hidden">
      <SidebarNav
        activeNav={activeNav}
        expanded={expanded}
        onProfileClick={() => setProfileOpen(true)}
        moduleAccess={moduleAccess}
      />

      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        <OfflineBanner />
        <header className="h-14 md:h-16 shrink-0 flex items-center justify-between gap-4 pl-3 pr-4 md:pl-4 md:pr-7 bg-card border-b border-border">
          <div className="hidden items-center gap-2 lg:flex">
            <button
              type="button"
              onClick={toggleExpanded}
              aria-label="Menú"
              aria-expanded={expanded}
              className="flex items-center justify-center size-[38px] rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-[120ms] cursor-pointer"
            >
              {expanded ? (
                <PanelLeftClose size={20} strokeWidth={1.75} />
              ) : (
                <PanelLeftOpen size={20} strokeWidth={1.75} />
              )}
            </button>
            <p className="text-sm font-semibold text-foreground">
              Plataforma de gestión agropecuaria
            </p>
          </div>
          {/* Below `lg` there is no sidebar to carry the brand, so the header does. */}
          <div className="flex min-w-0 items-center gap-2.5 lg:hidden">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-sidebar">
              <img src="/logo.png" alt="TerraCore" className="size-[26px] object-contain" />
            </span>
            <div className="flex min-w-0 flex-col gap-[3px]">
              <p className="text-[15px] font-bold leading-none tracking-[-0.01em] text-foreground">
                TerraCore
              </p>
              <p className="hidden text-[10px] font-semibold uppercase leading-none tracking-[0.12em] text-muted-foreground sm:block">
                Plataforma de gestión agropecuaria
              </p>
            </div>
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
                  ? `Tu prueba gratuita termina el ${fmtLongDate(tenantStatus.trial_ends_at)}${tenantStatus.days_remaining !== null ? ` (quedan ${tenantStatus.days_remaining} día${tenantStatus.days_remaining === 1 ? '' : 's'})` : ''}. Agrega tu tarjeta para poder continuar cuando termine.`
                  : 'Agrega tu tarjeta para iniciar tu prueba gratuita de 14 días.'}
              </span>
              <Link
                to="/suscripcion"
                className="inline-flex shrink-0 items-center gap-1 font-semibold underline underline-offset-2"
              >
                <Icon name="credit-card" size={14} />
                Agregar tarjeta
              </Link>
            </div>
          )}

        {isAdmin &&
          tenantStatus &&
          (tenantStatus.billing_status === 'cancelled' || !tenantStatus.active) &&
          !tenantStatus.trial_expired &&
          !onSubscription && <BlockedScreen />}

        <main
          // `tc-main-pad` (index.css) clears the bottom menu, below `lg` only.
          className={`tc-main-pad flex-1 relative h-full${fullHeight ? ' overflow-y-auto lg:overflow-hidden lg:flex lg:flex-col' : ' overflow-y-auto'}`}
        >
          {/* Full-screen only where nothing behind it can be used. A trial that ended
              without a plan leaves the account active and readable (the backend
              answers reads and refuses writes), so it gets the banner above with
              the way to add a card instead of hiding the data. */}
          {isAdmin &&
            tenantStatus?.trial_expired &&
            !isTrialReadOnly(tenantStatus) &&
            !onSubscription && (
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
                    Tu periodo de prueba terminó. Compra un plan para continuar usando TerraCore.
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
                      <Button
                        iconLeft={<Icon name="sparkles" size={16} />}
                        variant="primary"
                        className="w-full cursor-pointer"
                      >
                        Ver planes
                      </Button>
                    </a>
                    <Button
                      iconLeft={<Icon name="key-round" size={16} />}
                      variant="outline"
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
          onNotify={showToast}
        />
      )}

      {toast && (
        <div className="fixed right-4 top-4 sm:right-6 sm:top-6 z-[400] pointer-events-none">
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

      <FacilityRequiredModal />
      <FacilityLockTooltip />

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
