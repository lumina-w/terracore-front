import { financeResources } from './resources'
import type { FinancePlanLevel } from './types'

export type FinanceTabKey =
  | 'resumen'
  | 'ventas'
  | 'gastos'
  | 'compras'
  | 'proveedores'
  | 'personal'
  | 'historico'
  | 'rentabilidad'
  | 'perdidas'
  | 'recursos'

export interface FinanceTab {
  key: FinanceTabKey
  label: string
  icon: string
  /** Lowest plan level the backend serves this tab to. */
  minLevel: FinancePlanLevel
  /**
   * Whether the endpoint behind the tab honours `?facility=`. One does not:
   * `suppliers/` ignores the param on purpose, since a supplier is contracted
   * company-wide and bought from at any facility. The facility of a purchase
   * lives on the purchase, not on the supplier. `statements/` does since the
   * history is also saved per facility; against a backend from before that, the
   * tab falls back to the consolidated history and says so (`StatementsTab`).
   */
  facilityScoped: boolean
}

const LEVEL_ORDER: Record<FinancePlanLevel, number> = {
  semilla: 0,
  profesional: 1,
  enterprise: 2,
}

export const FINANCE_TABS: FinanceTab[] = [
  {
    key: 'resumen',
    label: 'Resumen',
    icon: 'circle-dollar-sign',
    minLevel: 'semilla',
    facilityScoped: true,
  },
  {
    key: 'ventas',
    label: 'Ventas',
    icon: 'hand-coins',
    minLevel: 'semilla',
    facilityScoped: true,
  },
  {
    key: 'gastos',
    label: 'Gastos',
    icon: 'receipt',
    minLevel: 'semilla',
    facilityScoped: true,
  },
  {
    key: 'compras',
    label: 'Compras',
    icon: 'shopping-cart',
    minLevel: 'profesional',
    facilityScoped: true,
  },
  {
    key: 'proveedores',
    label: 'Proveedores',
    icon: 'truck',
    minLevel: 'profesional',
    facilityScoped: false,
  },
  {
    key: 'personal',
    label: 'Personal',
    icon: 'hard-hat',
    minLevel: 'semilla',
    facilityScoped: true,
  },
  {
    key: 'historico',
    label: 'Histórico',
    icon: 'history',
    minLevel: 'semilla',
    facilityScoped: true,
  },
  {
    key: 'rentabilidad',
    label: 'Rentabilidad',
    icon: 'percent',
    // Per crop and per animal from Semilla; per batch (`batch-costs/`) from Profesional.
    minLevel: 'semilla',
    facilityScoped: true,
  },
  {
    key: 'perdidas',
    label: 'Pérdidas',
    icon: 'trending-down',
    minLevel: 'enterprise',
    facilityScoped: true,
  },
  {
    key: 'recursos',
    label: 'Recursos',
    icon: 'book-open',
    // Shown only while the plan has a guide of its own (`resources.ts`).
    minLevel: 'semilla',
    facilityScoped: false,
  },
]

/**
 * The create button each tab puts in the page header, next to the title. A tab
 * left out (Resumen, Histórico...) has none, and the header actions fold away.
 */
export const FINANCE_CREATE: Partial<Record<FinanceTabKey, { label: string; icon: string }>> = {
  ventas: { label: 'Agregar venta', icon: 'hand-coins' },
  gastos: { label: 'Agregar gasto', icon: 'receipt' },
  compras: { label: 'Agregar compra', icon: 'shopping-cart' },
  proveedores: { label: 'Agregar proveedor', icon: 'truck' },
  personal: { label: 'Agregar trabajador', icon: 'hard-hat' },
  perdidas: { label: 'Agregar pérdida', icon: 'trending-down' },
}

/** A tab whose create form is opened from the page header. */
export interface TabCreateProps {
  creating: boolean
  onCreatingChange: (open: boolean) => void
}

export function isFacilityScoped(key: FinanceTabKey): boolean {
  return FINANCE_TABS.find((tab) => tab.key === key)?.facilityScoped ?? false
}

export function hasLevel(level: FinancePlanLevel, required: FinancePlanLevel): boolean {
  return LEVEL_ORDER[level] >= LEVEL_ORDER[required]
}

export function visibleFinanceTabs(level: FinancePlanLevel): FinanceTab[] {
  return FINANCE_TABS.filter(
    (tab) =>
      hasLevel(level, tab.minLevel) &&
      (tab.key !== 'recursos' || financeResources(level).length > 0),
  )
}

/**
 * Falls back to the summary when the requested tab is above the plan: the level
 * arrives with the summary, so a tab can stop being available after a downgrade
 * while it is selected.
 */
export function resolveActiveTab(level: FinancePlanLevel, requested: FinanceTabKey): FinanceTabKey {
  return visibleFinanceTabs(level).some((tab) => tab.key === requested) ? requested : 'resumen'
}
