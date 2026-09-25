import { useState } from 'react'
import { AppLayout } from '@/components/layout/AppLayout'
import { ScopeBadge } from '@/components/shared/ScopeBadge'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { useActiveFacility } from '@/context/facility-context'
import { cn } from '@/lib/utils'
import { useFinanceSummary } from '@/hooks/useFinance'
import { LossesTab } from './LossesTab'
import { LoteCostsTab } from './LoteCostsTab'
import { PurchasesTab } from './PurchasesTab'
import { StatementsTab } from './StatementsTab'
import { SummaryTab } from './SummaryTab'
import { SuppliersTab } from './SuppliersTab'
import { isFacilityScoped, resolveActiveTab, visibleFinanceTabs, type FinanceTabKey } from './tabs'

const PLAN_LABELS: Record<string, string> = {
  semilla: 'Plan Semilla',
  profesional: 'Plan Profesional',
  enterprise: 'Plan Enterprise',
}

export function FinancePage() {
  const { summary, loading, error, refetch } = useFinanceSummary()
  const { activeFacility } = useActiveFacility()
  const [requestedTab, setRequestedTab] = useState<FinanceTabKey>('resumen')

  if (loading) {
    return (
      <AppLayout activeNav="finance">
        <div className="p-8 text-sm text-muted-foreground">Cargando…</div>
      </AppLayout>
    )
  }

  if (error || !summary) {
    return (
      <AppLayout activeNav="finance">
        <div className="p-8 flex flex-col items-start gap-3">
          <p className="text-sm text-destructive-900">
            No se pudo cargar la información financiera{error ? `: ${error}` : '.'}
          </p>
          <Button
            variant="secondary"
            iconLeft={<Icon name="refresh-cw" size={14} />}
            onClick={refetch}
          >
            Reintentar
          </Button>
        </div>
      </AppLayout>
    )
  }

  const tabs = visibleFinanceTabs(summary.plan_level)
  const activeTab = resolveActiveTab(summary.plan_level, requestedTab)
  const tabIsScoped = isFacilityScoped(activeTab)

  return (
    <AppLayout activeNav="finance">
      <div className="p-4 md:p-6 lg:p-8 space-y-6 max-w-5xl mx-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-bold text-foreground tracking-tight">Finanzas</h1>
              <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
                {PLAN_LABELS[summary.plan_level] ?? summary.plan_level}
              </span>
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">
              Resumen financiero estimado · {summary.mes}
            </p>
            <p className="text-xs text-muted-foreground mt-1 italic">
              Los valores son estimados basados en precios registrados en cada módulo.
              {activeFacility &&
                tabIsScoped &&
                ' Los registros sin sede asignada solo cuentan en el consolidado.'}
            </p>
          </div>
          <ScopeBadge scoped={tabIsScoped} />
        </div>

        {activeFacility && !tabIsScoped && (
          <p className="flex items-start gap-2 rounded-md border border-border bg-muted px-3 py-2 text-xs text-muted-foreground">
            <Icon name="info" size={14} className="mt-0.5 shrink-0" />
            Esta sección es siempre consolidada: incluye todas las sedes, no solo{' '}
            {activeFacility.name}.
          </p>
        )}

        <div
          role="tablist"
          aria-label="Secciones de finanzas"
          className="flex gap-1 overflow-x-auto bg-muted p-1 rounded-md"
        >
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.key}
              onClick={() => setRequestedTab(tab.key)}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-sm whitespace-nowrap cursor-pointer',
                'transition-all duration-[120ms] ease-[cubic-bezier(0.2,0,0.1,1)]',
                'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
                activeTab === tab.key
                  ? 'bg-white shadow-xs text-primary font-semibold'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Icon name={tab.icon} size={14} />
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === 'resumen' && <SummaryTab summary={summary} />}
        {activeTab === 'historico' && <StatementsTab planLevel={summary.plan_level} />}
        {activeTab === 'rentabilidad' && <LoteCostsTab />}
        {activeTab === 'proveedores' && <SuppliersTab />}
        {activeTab === 'compras' && <PurchasesTab />}
        {activeTab === 'perdidas' && <LossesTab />}
      </div>
    </AppLayout>
  )
}
