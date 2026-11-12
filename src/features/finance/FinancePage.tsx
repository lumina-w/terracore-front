import { useState } from 'react'
import { AppLayout } from '@/components/layout/AppLayout'
import { ScopeBadge } from '@/components/shared/ScopeBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/molecules/notice'
import { PageHeader } from '@/components/molecules/page-header'
import { Icon } from '@/components/ui/icon'
import { useActiveFacility } from '@/context/facility-context'
import { cn } from '@/lib/utils'
import { useFinanceSummary } from '@/hooks/useFinance'
import { LocalFigureNotice } from './LocalFigureNotice'
import { LossesTab } from './LossesTab'
import { ProfitabilityTab } from './ProfitabilityTab'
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
  const { summary, loading, error, refetch, source, hasPending } = useFinanceSummary()
  const { activeFacility } = useActiveFacility()
  const [requestedTab, setRequestedTab] = useState<FinanceTabKey>('resumen')
  // Histórico follows the facility unless the backend only has the consolidated
  // history (one from before it existed per facility): the tab reports it.
  const [historyConsolidatedOnly, setHistoryConsolidatedOnly] = useState(false)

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
  const tabIsScoped =
    isFacilityScoped(activeTab) && !(activeTab === 'historico' && historyConsolidatedOnly)

  return (
    <AppLayout activeNav="finance">
      <div className="p-4 md:p-6 lg:p-8 space-y-6 max-w-5xl mx-auto">
        <PageHeader
          title={
            <span className="flex flex-wrap items-center gap-2.5">
              Finanzas
              <Badge tone="neutral" dot={false}>
                {PLAN_LABELS[summary.plan_level] ?? summary.plan_level}
              </Badge>
            </span>
          }
          subtitle={`Resumen financiero estimado · ${summary.mes}`}
          actions={<ScopeBadge scoped={tabIsScoped} />}
        />

        <LocalFigureNotice source={source} hasPending={hasPending} />

        <Notice tone="brand" icon={<Icon name="info" size={16} className="shrink-0" />}>
          Los valores son estimados basados en precios registrados en cada módulo.
          {activeFacility &&
            tabIsScoped &&
            ' Los registros sin sede asignada solo cuentan en el consolidado.'}
        </Notice>

        {activeFacility && !tabIsScoped && (
          <Notice
            tone="info"
            className="bg-muted border-border text-muted-foreground"
            icon={<Icon name="building-2" size={14} className="shrink-0" />}
          >
            Esta sección es siempre consolidada: incluye todas las sedes, no solo{' '}
            {activeFacility.name}.
          </Notice>
        )}

        <div
          role="tablist"
          aria-label="Secciones de finanzas"
          className="flex gap-1 overflow-x-auto border-b border-border"
        >
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.key}
              onClick={() => setRequestedTab(tab.key)}
              className={cn(
                '-mb-px inline-flex items-center gap-1.5 border-b-2 px-3.5 h-11 text-md whitespace-nowrap cursor-pointer',
                'transition-colors duration-[120ms] ease-standard',
                'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
                activeTab === tab.key
                  ? 'border-primary text-primary font-semibold'
                  : 'border-transparent text-muted-foreground font-medium hover:text-foreground',
              )}
            >
              <Icon name={tab.icon} size={16} />
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === 'resumen' && <SummaryTab summary={summary} />}
        {activeTab === 'historico' && (
          <StatementsTab
            planLevel={summary.plan_level}
            onConsolidatedOnly={setHistoryConsolidatedOnly}
          />
        )}
        {activeTab === 'rentabilidad' && <ProfitabilityTab planLevel={summary.plan_level} />}
        {activeTab === 'proveedores' && <SuppliersTab />}
        {activeTab === 'compras' && <PurchasesTab />}
        {activeTab === 'perdidas' && <LossesTab />}
      </div>
    </AppLayout>
  )
}
