import type { FinancePlanLevel } from './types'

export type FinanceTabKey =
  | 'resumen'
  | 'historico'
  | 'rentabilidad'
  | 'proveedores'
  | 'compras'
  | 'perdidas'

export interface FinanceTab {
  key: FinanceTabKey
  label: string
  icon: string
  /** Lowest plan level the backend serves this tab to. */
  minLevel: FinancePlanLevel
}

const LEVEL_ORDER: Record<FinancePlanLevel, number> = {
  semilla: 0,
  profesional: 1,
  enterprise: 2,
}

export const FINANCE_TABS: FinanceTab[] = [
  { key: 'resumen',      label: 'Resumen',      icon: 'circle-dollar-sign', minLevel: 'semilla' },
  { key: 'historico',    label: 'Histórico',    icon: 'history',            minLevel: 'semilla' },
  { key: 'rentabilidad', label: 'Rentabilidad', icon: 'percent',            minLevel: 'profesional' },
  { key: 'proveedores',  label: 'Proveedores',  icon: 'truck',              minLevel: 'profesional' },
  { key: 'compras',      label: 'Compras',      icon: 'shopping-cart',      minLevel: 'profesional' },
  { key: 'perdidas',     label: 'Pérdidas',     icon: 'trending-down',      minLevel: 'enterprise' },
]

export function hasLevel(level: FinancePlanLevel, required: FinancePlanLevel): boolean {
  return LEVEL_ORDER[level] >= LEVEL_ORDER[required]
}

export function visibleFinanceTabs(level: FinancePlanLevel): FinanceTab[] {
  return FINANCE_TABS.filter(tab => hasLevel(level, tab.minLevel))
}

/**
 * Falls back to the summary when the requested tab is above the plan: the level
 * arrives with the summary, so a tab can stop being available after a downgrade
 * while it is selected.
 */
export function resolveActiveTab(level: FinancePlanLevel, requested: FinanceTabKey): FinanceTabKey {
  return visibleFinanceTabs(level).some(tab => tab.key === requested) ? requested : 'resumen'
}
