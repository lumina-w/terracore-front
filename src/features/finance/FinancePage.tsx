import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PageSkeleton } from '@/components/ui/skeleton'
import { isPlanSellable, isPlanWaitlisted } from '@/lib/plan'
import { UpgradeAction } from '@/components/shared/UpgradeAction'
import { AppLayout } from '@/components/layout/AppLayout'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { Badge } from '@/components/ui/badge'
import { Notice } from '@/components/molecules/notice'
import { PageHeader } from '@/components/molecules/page-header'
import { ModuleActions } from '@/components/molecules/module-actions'
import { Segment } from '@/components/molecules/segmented'
import { PageTabs } from '@/components/molecules/page-tabs'
import { Icon } from '@/components/ui/icon'
import { useRole } from '@/hooks/useRole'
import { useActiveFacility } from '@/context/facility-context'
import { useFinanceSummary, useSuppliers } from '@/hooks/useFinance'
import { useTabActions, type TabCreateAction } from '@/hooks/useTabActions'
import { useLeaveTo, useReopen } from '@/hooks/useReturnTo'
import { useTour } from '@/hooks/useTour'
import type { DetailFigure } from '@/features/finance/moneyTypes'
import { ExpensesTab } from '@/features/finance/ExpensesTab'
import { FinanceTrendCard } from '@/features/finance/FinanceTrendCard'
import { FinancePeriodProvider } from '@/features/finance/useFinancePeriod'
import type { OpenTarget } from '@/features/finance/FigureDetailModal'
import { LockedFinanceTab } from '@/features/finance/LockedFinanceTab'
import { LossesTab } from '@/features/finance/LossesTab'
import { PersonnelTab } from '@/features/finance/PersonnelTab'
import { ProfitabilityTab } from '@/features/finance/ProfitabilityTab'
import { PurchasesTab } from '@/features/finance/PurchasesTab'
import { ResourcesTab } from '@/features/finance/ResourcesTab'
import { SalesTab } from '@/features/finance/SalesTab'
import { StatementsTab } from '@/features/finance/StatementsTab'
import { SummaryTab } from '@/features/finance/SummaryTab'
import { SuppliersTab } from '@/features/finance/SuppliersTab'
import {
  FINANCE_CREATE,
  isFacilityScoped,
  isLockedTabKey,
  lockedFinanceTabs,
  resolveActiveTab,
  visibleFinanceTabs,
  type FinanceTabKey,
  type TabCreateProps,
} from '@/features/finance/tabs'

// What the next plan adds to these figures; Enterprise has no next plan.
const FINANCE_UPSELL: Record<string, { text: string; plan: 'profesional' | 'enterprise' }> = {
  semilla: {
    text: '¿Quieres saber si tu finca gana dinero? Con Profesional registras compras, proveedores y pérdidas, y ves la rentabilidad de cada lote, animal y cultivo.',
    plan: 'profesional',
  },
  profesional: {
    text: '¿Quieres más detalle? Con Enterprise ves tus costos fijos y variables y sumas sedes y usuarios sin tope.',
    plan: 'enterprise',
  },
}

// What the plan's own tabs hold; a locked tab is not something the tenant has yet.
const SUBTITLE_MODULES: Record<string, string> = {
  semilla: 'Ventas, gastos y personal',
  profesional: 'Ventas, gastos, compras, proveedores, pérdidas y personal',
  enterprise: 'Ventas, gastos, compras, proveedores, pérdidas y personal',
}

const PLAN_LABELS: Record<string, string> = {
  semilla: 'Plan Semilla',
  profesional: 'Plan Profesional',
  enterprise: 'Plan Enterprise',
}

export function FinancePage() {
  const { summary, loading, error, refetch } = useFinanceSummary()
  const { activeFacility } = useActiveFacility()
  // `?tab=ventas&lote=<id>&cantidad=<n>&fecha=<yyyy-mm-dd>`: Producción's
  // "Registrar salida > Venta" of a batch.
  const [searchParams, setSearchParams] = useSearchParams()
  const saleBatch = searchParams.get('lote')
  const tabParam = searchParams.get('tab') as FinanceTabKey | null
  const wantsVariacion = searchParams.get('focus') === 'variacion'
  const [requestedTab, setRequestedTab] = useState<FinanceTabKey>(
    saleBatch ? 'ventas' : (tabParam ?? 'resumen'),
  )
  useEffect(() => {
    if (tabParam) setRequestedTab(tabParam)
  }, [tabParam])
  const [trendPeriod, setTrendPeriod] = useState<'2' | '6'>(wantsVariacion ? '2' : '6')
  const [summaryFocus, setSummaryFocus] = useState<string | null>(
    wantsVariacion ? 'variacion' : null,
  )
  const { startSpotlight } = useTour()

  useEffect(() => {
    if (!wantsVariacion || loading || !summary) return
    setRequestedTab('resumen')
    setTrendPeriod('2')
    setSummaryFocus('variacion')
    setSearchParams({}, { replace: true })
    const timer = window.setTimeout(() => {
      const target = document.querySelector('[data-tour="finance-trend"]')
        ? '[data-tour="finance-trend"]'
        : '[data-tour="finance-summary-period"]'
      if (!document.querySelector(target)) return
      startSpotlight([
        {
          element: target,
          title: 'Variación vs. mes anterior',
          icon: 'dollar-sign',
          intro:
            'El filtro general del resumen muestra el rango de este mes y el anterior, y aquí ves la comparativa mes a mes.',
          position: 'top',
        },
      ])
    }, 150)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsVariacion, loading, summary])
  // The record a figure of the summary led to: its tab opens it.
  const [focus, setFocus] = useState<string | null>(null)
  const [historyConsolidatedOnly, setHistoryConsolidatedOnly] = useState(false)
  // The summary figure a record was opened from: closing the record reopens it,
  // also when it was in another module (back from Animales or Salud animal).
  const reopen = useReopen<{ figure: DetailFigure }>()
  const [returnFigure, setReturnFigure] = useState<DetailFigure | null>(reopen?.figure ?? null)
  const leaveTo = useLeaveTo()
  const { isAdmin, canWrite } = useRole()
  const { suppliers } = useSuppliers()
  // The tab whose create form the header button opened.
  const [creatingTab, setCreatingTab] = useState<FinanceTabKey | null>(null)
  const createProps = (tab: FinanceTabKey): TabCreateProps => ({
    creating: creatingTab === tab,
    onCreatingChange: (open) => setCreatingTab(open ? tab : null),
  })
  const createActions: Partial<Record<FinanceTabKey, TabCreateAction>> = {}
  for (const [tab, action] of Object.entries(FINANCE_CREATE) as [
    FinanceTabKey,
    { label: string; icon: string },
  ][]) {
    createActions[tab] = {
      ...action,
      onCreate: canWrite ? () => setCreatingTab(tab) : undefined,
      // A purchase is bought from an active supplier.
      disabled: tab === 'compras' && !suppliers.some((s) => s.isActive),
    }
  }
  const lockedKeys = summary ? lockedFinanceTabs(summary.plan_level).map((t) => t.key) : []
  const lockedTab =
    lockedKeys.includes(requestedTab) && isLockedTabKey(requestedTab) ? requestedTab : null
  const activeKey = summary ? resolveActiveTab(summary.plan_level, requestedTab) : requestedTab
  // A locked tab has nothing to create: its header actions fold away like Resumen's.
  const tabActions = useTabActions<FinanceTabKey>(lockedTab ? 'resumen' : activeKey, createActions)

  const openRecord = (target: OpenTarget, from: DetailFigure) => {
    if (target.kind === 'animal') return leaveTo('/animales', { figure: from })
    if (target.kind === 'health_event') return leaveTo('/salud-animal', { figure: from })
    if (target.kind === 'crop') return leaveTo('/cultivos', { figure: from })
    if (target.kind === 'supply') return leaveTo('/insumos', { figure: from })
    if (target.kind === 'tool') return leaveTo('/herramientas', { figure: from })
    if (target.kind === 'loss') {
      setReturnFigure(from)
      setRequestedTab('perdidas')
      return
    }
    setReturnFigure(from)
    const tab: FinanceTabKey =
      target.kind === 'sale' ? 'ventas' : target.kind === 'expense' ? 'gastos' : 'compras'
    setFocus(target.id)
    setRequestedTab(tab)
  }

  const backToSummary = () => setRequestedTab('resumen')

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
        <ErrorScreen message={error ?? undefined} onRetry={refetch} />
      </AppLayout>
    )
  }

  const tabs = visibleFinanceTabs(summary.plan_level)
  const locked = lockedFinanceTabs(summary.plan_level)
  const activeTab = resolveActiveTab(summary.plan_level, requestedTab)
  // The tab body on screen: none of the plan's own while a locked tab is open.
  const contentTab: FinanceTabKey | null = lockedTab ? null : activeTab
  const tabIsScoped = isFacilityScoped(activeTab)
  // A guide holds no figures, so neither the scope nor the facility notice applies to it.
  const showsFigures = !lockedTab && activeTab !== 'recursos'
  // Only an admin can change the plan, so nobody else is pointed at Suscripción.
  const nextOffer = isAdmin ? FINANCE_UPSELL[summary.plan_level] : undefined
  const upsell =
    nextOffer && (isPlanSellable(nextOffer.plan) || isPlanWaitlisted(nextOffer.plan))
      ? nextOffer
      : undefined

  return (
    <AppLayout activeNav="finance">
      <div className="p-4 md:p-6 lg:p-8 space-y-6">
        <PageHeader
          title={
            <span className="flex flex-wrap items-center gap-2.5">
              Finanzas de tu finca
              <Badge tone="neutral" dot={false}>
                {PLAN_LABELS[summary.plan_level] ?? summary.plan_level}
              </Badge>
            </span>
          }
          subtitle={`${SUBTITLE_MODULES[summary.plan_level] ?? SUBTITLE_MODULES.semilla} en un solo lugar, con el resultado estimado del periodo. Mes: ${summary.mes}.`}
          actions={<ModuleActions {...tabActions} />}
        />

        <Notice tone="brand" icon={<Icon name="info" size={16} className="shrink-0" />}>
          Los valores son estimados basados en precios registrados en cada módulo.
          {activeFacility &&
            tabIsScoped &&
            ' Los registros sin sede asignada solo cuentan en el consolidado.'}
          {upsell && (
            <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
              {upsell.text}
              <UpgradeAction plan={upsell.plan} variant="text" />
            </span>
          )}
        </Notice>

        {activeFacility &&
          showsFigures &&
          (!tabIsScoped || (activeTab === 'historico' && historyConsolidatedOnly)) && (
            <Notice
              tone="info"
              className="bg-muted border-border text-muted-foreground"
              icon={<Icon name="building-2" size={14} className="shrink-0" />}
            >
              Esta sección es siempre consolidada: incluye todas las sedes, no solo{' '}
              {activeFacility.name}.
            </Notice>
          )}

        <PageTabs
          ariaLabel="Secciones de finanzas"
          value={lockedTab ?? activeTab}
          onValueChange={(nv) => {
            setReturnFigure(null)
            setCreatingTab(null)
            setRequestedTab(nv as FinanceTabKey)
          }}
        >
          {tabs.map((tab) => (
            <Segment key={tab.key} value={tab.key}>
              <Icon name={tab.icon} size={15} />
              {tab.label}
            </Segment>
          ))}
          {locked.map((tab) => (
            <Segment key={tab.key} value={tab.key}>
              <Icon name="lock" size={15} />
              {tab.label}
            </Segment>
          ))}
        </PageTabs>

        <FinancePeriodProvider>
          <div key={lockedTab ?? activeTab} className="animate-tc-fade-up">
            {lockedTab && <LockedFinanceTab tab={lockedTab} />}
            {contentTab === 'resumen' && (
              <SummaryTab
                summary={summary}
                onOpenRecord={openRecord}
                initialDetail={returnFigure}
                initialFocus={summaryFocus}
                trend={<FinanceTrendCard level={summary.plan_level} initialPeriod={trendPeriod} />}
              />
            )}
            {contentTab === 'ventas' && (
              <SalesTab
                focusId={focus}
                onFocused={() => setFocus(null)}
                onFocusClosed={backToSummary}
                newSaleBatch={saleBatch}
                newSaleQuantity={searchParams.get('cantidad')}
                newSaleDate={searchParams.get('fecha')}
                {...createProps('ventas')}
                onNewSaleOpened={() => setSearchParams({}, { replace: true })}
              />
            )}
            {contentTab === 'gastos' && (
              <ExpensesTab
                {...createProps('gastos')}
                planLevel={summary.plan_level}
                focusId={focus}
                onFocused={() => setFocus(null)}
                onFocusClosed={backToSummary}
              />
            )}
            {contentTab === 'personal' && <PersonnelTab {...createProps('personal')} />}
            {contentTab === 'historico' && (
              <StatementsTab
                planLevel={summary.plan_level}
                onConsolidatedOnly={setHistoryConsolidatedOnly}
              />
            )}
            {contentTab === 'rentabilidad' && <ProfitabilityTab />}
            {contentTab === 'proveedores' && <SuppliersTab {...createProps('proveedores')} />}
            {contentTab === 'compras' && (
              <PurchasesTab
                {...createProps('compras')}
                focusId={focus}
                onFocused={() => setFocus(null)}
                onFocusClosed={backToSummary}
              />
            )}
            {contentTab === 'perdidas' && <LossesTab {...createProps('perdidas')} />}
            {contentTab === 'recursos' && <ResourcesTab planLevel={summary.plan_level} />}
          </div>
        </FinancePeriodProvider>
      </div>
    </AppLayout>
  )
}
