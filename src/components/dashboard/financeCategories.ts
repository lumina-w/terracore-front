import type { ExpenseBreakdown } from '@/features/finance/types'

/** The expense categories of the Resumen of Finanzas, with its own labels. */
export const EXPENSE_CATEGORIES: { key: keyof ExpenseBreakdown; label: string }[] = [
  { key: 'total', label: 'Todos los gastos' },
  { key: 'animales', label: 'Animales' },
  { key: 'insumos', label: 'Insumos consumidos' },
  { key: 'salud', label: 'Salud animal' },
  { key: 'cultivos', label: 'Cultivos' },
  { key: 'produccion', label: 'Costo de lo vendido' },
  { key: 'personal', label: 'Personal' },
  { key: 'otros', label: 'Otros gastos' },
  { key: 'herramientas', label: 'Herramientas' },
]
