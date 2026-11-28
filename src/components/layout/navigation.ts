import { type ModuleAccess } from '@/hooks/useModuleAccess'

export interface NavItem {
  key: string
  label: string
  icon: string
  href: string
  /** In the menu with a lock: the next plan sells it and its page says how to get it. */
  locked?: boolean
}

export interface NavGroup {
  label: string
  items: NavItem[]
}

export function getRoleFromToken(): string {
  try {
    const token = localStorage.getItem('tc_access') ?? sessionStorage.getItem('tc_access')
    if (!token) return 'readonly'
    const payload = JSON.parse(atob(token.split('.')[1]))
    return payload.role ?? 'readonly'
  } catch {
    return 'readonly'
  }
}

export function getRoleLabel(role: string): string {
  if (role === 'admin') return 'Administrador'
  if (role === 'operator') return 'Operario'
  return 'Colaborador'
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  return (
    (parts[0][0] ?? '') + (parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : '')
  ).toUpperCase()
}

export function decodeRole(): string {
  try {
    const token = localStorage.getItem('tc_access') ?? sessionStorage.getItem('tc_access')
    if (!token) return 'readonly'
    return JSON.parse(atob(token.split('.')[1])).role ?? 'readonly'
  } catch {
    return 'readonly'
  }
}

const navGroups: NavGroup[] = [
  {
    label: 'General',
    items: [
      {
        key: 'dashboard',
        label: 'Panel Central',
        icon: 'layout-dashboard',
        href: '/panel',
      },
    ],
  },
  {
    label: 'Operación',
    items: [
      { key: 'animales', label: 'Animales', icon: 'beef', href: '/animales' },
      { key: 'cultivos', label: 'Cultivos', icon: 'sprout', href: '/cultivos' },
      {
        key: 'produccion',
        label: 'Producción',
        icon: 'trending-up',
        href: '/produccion',
      },
      {
        key: 'salud',
        label: 'Salud Animal',
        icon: 'stethoscope',
        href: '/salud-animal',
      },
    ],
  },
  {
    label: 'Recursos',
    items: [
      {
        key: 'insumos',
        label: 'Insumos',
        icon: 'package',
        href: '/insumos',
      },
      {
        key: 'herramientas',
        label: 'Herramientas',
        icon: 'wrench',
        href: '/herramientas',
      },
    ],
  },
  {
    label: 'Gestión',
    items: [
      { key: 'finance', label: 'Finanzas', icon: 'dollar-sign', href: '/finanzas' },
      { key: 'facilities', label: 'Sedes', icon: 'map-pin', href: '/sedes' },
      { key: 'usuarios', label: 'Usuarios', icon: 'users', href: '/usuarios' },
      { key: 'billing', label: 'Suscripción', icon: 'credit-card', href: '/suscripcion' },
    ],
  },
]

/** Key of the module a route belongs to (`/sedes?accesos=1` is `facilities`), as the sidebar highlights it. */
export function navKeyForRoute(route: string): string {
  const path = route.split(/[?#]/)[0]
  for (const group of navGroups)
    for (const item of group.items)
      if (path === item.href || path.startsWith(`${item.href}/`)) return item.key
  return ''
}

/** Icon of the module a route belongs to (`/sedes?accesos=1` is Sedes), as the menu shows it. */
export function navIconForRoute(route: string): string | undefined {
  const path = route.split(/[?#]/)[0]
  for (const group of navGroups)
    for (const item of group.items)
      if (path === item.href || path.startsWith(`${item.href}/`)) return item.icon
  return undefined
}

export function getVisibleNavGroups(moduleAccess: ModuleAccess, userRole: string): NavGroup[] {
  return navGroups
    .map((group) => ({
      ...group,
      items: group.items
        // Herramientas is sold from Profesional: once the plan is known to lack it, the item
        // stays with a lock and opens the page that says so (`PlanRoute` `locked`).
        .map((item) =>
          item.key === 'herramientas' && !moduleAccess.tools && moduleAccess.planKnown !== false
            ? { ...item, icon: 'lock', locked: true }
            : item,
        )
        .filter((item) => {
          if (
            ['usuarios', 'facilities', 'finance', 'billing'].includes(item.key) &&
            userRole !== 'admin'
          )
            return false
          // Operation-type axis: these three disappear for a tenant that does
          // not produce that half, at any plan level.
          if (item.key === 'animales' && !moduleAccess.animals) return false
          if (item.key === 'salud' && !moduleAccess.healthAnimals) return false
          if (item.key === 'cultivos' && !moduleAccess.crops) return false
          if (item.key === 'herramientas' && !moduleAccess.tools && !item.locked) return false
          if (item.key === 'finance' && !moduleAccess.finance) return false
          if (item.key === 'facilities' && !moduleAccess.facilities) return false
          return true
        }),
    }))
    .filter((group) => group.items.length > 0)
}
