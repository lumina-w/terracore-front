import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { PageSkeleton } from '@/components/ui/skeleton'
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
import { ExpensesTab } from './ExpensesTab'
import type { OpenTarget } from './FigureDetailModal'
import { LocalFigureNotice } from './LocalFigureNotice'
import { LossesTab } from './LossesTab'
import { PersonnelTab } from './PersonnelTab'
import { ProfitabilityTab } from './ProfitabilityTab'
import { PurchasesTab } from './PurchasesTab'
import { ResourcesTab } from './ResourcesTab'
import { SalesTab } from './SalesTab'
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
  // `?tab=ventas&lote=<id>`: Producción's "Registrar salida > Venta" of a batch.
  const [searchParams, setSearchParams] = useSearchParams()
  const saleBatch = searchParams.get('lote')
  const [requestedTab, setRequestedTab] = useState<FinanceTabKey>(saleBatch ? 'ventas' : 'resumen')
  // The record a figure of the summary led to: its tab opens it.
  const [focus, setFocus] = useState<string | null>(null)
  const navigate = useNavigate()

  const openRecord = (target: OpenTarget) => {
    if (target.kind === 'animal') return navigate('/animales')
    if (target.kind === 'health_event') return navigate('/salud-animal')
    const tab: FinanceTabKey =
      target.kind === 'sale' ? 'ventas' : target.kind === 'expense' ? 'gastos' : 'compras'
    setFocus(target.id)
    setRequestedTab(tab)
  }

  if (loading) {
    return (
      <AppLayout activeNav="finance">
        <PageSkeleton label="Cargando finanzas…" />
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
            variant="outline"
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
  // A guide holds no figures, so neither the scope nor the facility notice applies to it.
  const showsFigures = activeTab !== 'recursos'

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
          actions={showsFigures ? <ScopeBadge scoped={tabIsScoped} /> : undefined}
        />

        <LocalFigureNotice source={source} hasPending={hasPending} />

        <Notice tone="brand" icon={<Icon name="info" size={16} className="shrink-0" />}>
          Los valores son estimados basados en precios registrados en cada módulo.
          {activeFacility &&
            tabIsScoped &&
            ' Los registros sin sede asignada solo cuentan en el consolidado.'}
        </Notice>

        {activeFacility && showsFigures && !tabIsScoped && (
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

        <div key={activeTab} className="animate-tc-fade-up">
          {activeTab === 'resumen' && <SummaryTab summary={summary} onOpenRecord={openRecord} />}
          {activeTab === 'ventas' && (
            <SalesTab
              focusId={focus}
              onFocused={() => setFocus(null)}
              newSaleBatch={saleBatch}
              onNewSaleOpened={() => setSearchParams({}, { replace: true })}
            />
          )}
          {activeTab === 'gastos' && (
            <ExpensesTab focusId={focus} onFocused={() => setFocus(null)} />
          )}
          {activeTab === 'personal' && <PersonnelTab />}
          {activeTab === 'historico' && <StatementsTab planLevel={summary.plan_level} />}
          {activeTab === 'rentabilidad' && <ProfitabilityTab />}
          {activeTab === 'proveedores' && <SuppliersTab />}
          {activeTab === 'compras' && (
            <PurchasesTab focusId={focus} onFocused={() => setFocus(null)} />
          )}
          {activeTab === 'perdidas' && <LossesTab />}
          {activeTab === 'recursos' && <ResourcesTab planLevel={summary.plan_level} />}
        </div>
      </div>
    </AppLayout>
  )
}
