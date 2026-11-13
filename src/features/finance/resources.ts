import type { FinancePlanLevel } from './types'

export interface FinanceResource {
  id: string
  title: string
  description: string
  /** Static file under `public/`, precached by the service worker so it opens offline. */
  href: string
  /** Name the browser saves the file with. */
  fileName: string
  meta: string
  /** Plans the resource describes. A guide written for one plan would mislead the others. */
  plans: FinancePlanLevel[]
}

export const FINANCE_RESOURCES: FinanceResource[] = [
  {
    id: 'guia-semilla',
    title: 'Cómo se calculan tus finanzas en Semilla',
    description:
      'De dónde sale cada cifra del resumen, en qué mes cuenta cada registro, por qué un insumo es gasto cuando entra y cómo se calcula la rentabilidad por cultivo y por animal, con el ejemplo de una finca.',
    href: '/recursos/finanzas-plan-semilla.pdf',
    fileName: 'TerraCore - Finanzas plan Semilla.pdf',
    meta: 'PDF · 9 páginas',
    plans: ['semilla'],
  },
]

export function financeResources(level: FinancePlanLevel): FinanceResource[] {
  return FINANCE_RESOURCES.filter((resource) => resource.plans.includes(level))
}
