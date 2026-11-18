import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { EmptyState } from '@/components/molecules/empty-state'
import { ModalLayer } from '@/components/molecules/modal-layer'
import { SearchField } from '@/components/molecules/search-field'
import { Badge } from '@/components/ui/badge'
import { Icon } from '@/components/ui/icon'
import { Tooltip } from '@/components/ui/info-tip'
import { CALCULATION_ENTRIES } from '@/features/finance/calculationGuide'
import { hasLevel, visibleFinanceTabs } from '@/features/finance/tabs'
import type { FinancePlanLevel } from '@/features/finance/types'
import type { ModuleAccess } from '@/hooks/useModuleAccess'
import { readStatusCache } from '@/lib/statusCache'
import { cn } from '@/lib/utils'

interface SearchDestination {
  id: string
  label: string
  category: 'Módulo' | 'Pestaña' | 'Sección' | 'Recurso' | 'Cuenta'
  icon: string
  primary?: boolean
  keywords?: string
  to?: string
  onSelect?: () => void
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
}

function savedPlanLevel(): FinancePlanLevel {
  // `/billing/status/` sends `plan`; `plan_level` only exists on finance payloads.
  const status = readStatusCache<{ plan?: string; plan_level?: string }>()
  const level = (status?.plan ?? status?.plan_level ?? '').toLowerCase()
  if (level === 'profesional' || level === 'enterprise') return level
  return 'semilla'
}

function buildDestinations(
  moduleAccess: ModuleAccess,
  isAdmin: boolean,
  planLevel: FinancePlanLevel,
): SearchDestination[] {
  return [
    {
      id: 'mod-panel',
      label: 'Panel Central',
      category: 'Módulo',
      icon: 'layout-dashboard',
      primary: true,
      keywords: 'inicio dashboard resumen indicadores',
      to: '/panel',
    },
    ...(moduleAccess.animals
      ? [
          {
            id: 'mod-animales',
            label: 'Animales',
            category: 'Módulo' as const,
            icon: 'beef',
            primary: true,
            keywords: 'hato ganado bovinos porcinos aves',
            to: '/animales',
          },
        ]
      : []),
    ...(moduleAccess.crops
      ? [
          {
            id: 'mod-cultivos',
            label: 'Cultivos',
            category: 'Módulo' as const,
            icon: 'sprout',
            primary: true,
            keywords: 'siembra cosecha lotes agricola',
            to: '/cultivos',
          },
        ]
      : []),
    {
      id: 'mod-insumos',
      label: 'Insumos',
      category: 'Módulo',
      icon: 'package',
      primary: true,
      keywords: 'inventario stock bodega entradas salidas',
      to: '/insumos',
    },
    {
      id: 'tab-insumos-inventario',
      label: 'Insumos > Inventario',
      category: 'Pestaña',
      icon: 'rows-3',
      keywords: 'insumos stock bodega productos',
      to: '/insumos?tab=inventario',
    },
    {
      id: 'tab-insumos-movimientos',
      label: 'Insumos > Movimientos',
      category: 'Pestaña',
      icon: 'history',
      keywords: 'insumos entradas salidas kardex historial',
      to: '/insumos?tab=movimientos',
    },
    ...(moduleAccess.tools
      ? [
          {
            id: 'mod-herramientas',
            label: 'Herramientas',
            category: 'Módulo' as const,
            icon: 'wrench',
            primary: true,
            keywords: 'equipos maquinaria mantenimiento',
            to: '/herramientas',
          },
        ]
      : []),
    {
      id: 'mod-produccion',
      label: 'Producción',
      category: 'Módulo',
      icon: 'trending-up',
      primary: true,
      keywords: 'lotes leche huevos carne cosecha',
      to: '/produccion',
    },
    {
      id: 'tab-produccion-activos',
      label: 'Producción > Activos',
      category: 'Pestaña',
      icon: 'package-check',
      keywords: 'produccion lotes disponibles stock',
      to: '/produccion?tab=activos',
    },
    {
      id: 'tab-produccion-historial',
      label: 'Producción > Historial',
      category: 'Pestaña',
      icon: 'history',
      keywords: 'produccion lotes vendidos anulados cerrados',
      to: '/produccion?tab=historial',
    },
    ...(moduleAccess.healthAnimals
      ? [
          {
            id: 'mod-salud',
            label: 'Salud Animal',
            category: 'Módulo' as const,
            icon: 'stethoscope',
            primary: true,
            keywords: 'vacunas tratamientos veterinario eventos',
            to: '/salud-animal',
          },
          {
            id: 'tab-salud-alertas',
            label: 'Salud Animal > Alertas',
            category: 'Pestaña' as const,
            icon: 'triangle-alert',
            keywords: 'salud animal vacunas proximas vencidas',
            to: '/salud-animal?tab=alertas',
          },
          {
            id: 'tab-salud-por-animal',
            label: 'Salud Animal > Por animal',
            category: 'Pestaña' as const,
            icon: 'beef',
            keywords: 'salud animal ficha veterinaria',
            to: '/salud-animal?tab=por-animal',
          },
          {
            id: 'tab-salud-historial',
            label: 'Salud Animal > Historial',
            category: 'Pestaña' as const,
            icon: 'history',
            keywords: 'salud animal eventos pasados registro',
            to: '/salud-animal?tab=historial',
          },
        ]
      : []),
    ...(isAdmin
      ? [
          {
            id: 'mod-usuarios',
            label: 'Usuarios',
            category: 'Módulo' as const,
            icon: 'users',
            primary: true,
            keywords: 'equipo roles permisos invitaciones',
            to: '/usuarios',
          },
        ]
      : []),
    ...(isAdmin && moduleAccess.facilities
      ? [
          {
            id: 'mod-sedes',
            label: 'Sedes',
            category: 'Módulo' as const,
            icon: 'map-pin',
            primary: true,
            keywords: 'fincas ubicaciones',
            to: '/sedes',
          },
          {
            id: 'sec-sedes-accesos',
            label: 'Sedes > Accesos por sede',
            category: 'Sección' as const,
            icon: 'shield-check',
            keywords: 'permisos usuarios sedes',
            to: '/sedes?accesos=1',
          },
        ]
      : []),
    ...(isAdmin && moduleAccess.finance
      ? [
          {
            id: 'mod-finanzas',
            label: 'Finanzas',
            category: 'Módulo' as const,
            icon: 'dollar-sign',
            primary: true,
            keywords: 'dinero plata utilidad caja patrimonio',
            to: '/finanzas',
          },
          ...visibleFinanceTabs(planLevel).map((tab) => ({
            id: `tab-finanzas-${tab.key}`,
            label: `Finanzas > ${tab.label}`,
            category: (tab.key === 'recursos' ? 'Recurso' : 'Pestaña') as 'Pestaña' | 'Recurso',
            icon: tab.icon,
            keywords: `finanzas ${tab.label}`,
            to: `/finanzas?tab=${tab.key}`,
          })),
          ...CALCULATION_ENTRIES.filter((entry) => hasLevel(planLevel, entry.minLevel)).map(
            (entry) => ({
              id: `rec-finanzas-${entry.key}`,
              label: `Finanzas > Recursos: ${entry.label}`,
              category: 'Recurso' as const,
              icon: 'calculator',
              keywords: `${entry.label} formula calculo como se calcula`,
              to: '/finanzas?tab=recursos',
            }),
          ),
        ]
      : []),
    ...(isAdmin
      ? [
          {
            id: 'mod-suscripcion',
            label: 'Suscripción',
            category: 'Módulo' as const,
            icon: 'credit-card',
            primary: true,
            keywords: 'plan facturacion pagos tarjeta licencia',
            to: '/suscripcion',
          },
        ]
      : []),
    {
      id: 'mod-actividad',
      label: 'Notificaciones',
      category: 'Módulo',
      icon: 'bell',
      primary: true,
      keywords: 'alertas avisos campana actividad historial',
      to: '/actividad',
    },
    {
      id: 'sec-actividad-prefs',
      label: 'Notificaciones > Preferencias',
      category: 'Sección',
      icon: 'sliders-horizontal',
      keywords: 'whatsapp push alertas configurar',
      to: '/actividad?preferencias=1',
    },
    {
      id: 'sec-perfil',
      label: 'Cuenta y perfil',
      category: 'Cuenta',
      icon: 'user-round',
      primary: true,
      keywords: 'cuenta perfil nombre contraseña clave',
      onSelect: () => window.dispatchEvent(new CustomEvent('tc:open-profile')),
    },
  ]
}

export function GlobalSearch({
  moduleAccess,
  isAdmin,
}: {
  moduleAccess: ModuleAccess
  isAdmin: boolean
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const navigate = useNavigate()
  const planLevel = savedPlanLevel()

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setQuery('')
        setActiveIndex(0)
        setOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const destinations = useMemo(
    () => buildDestinations(moduleAccess, isAdmin, planLevel),
    [moduleAccess, isAdmin, planLevel],
  )

  const results = useMemo(() => {
    const q = normalize(query)
    if (!q) return destinations.filter((d) => d.primary)
    return destinations.filter((item) =>
      normalize(`${item.label} ${item.category} ${item.keywords ?? ''}`).includes(q),
    )
  }, [destinations, query])

  const close = () => {
    setOpen(false)
    setQuery('')
    setActiveIndex(0)
  }

  const pick = (item: SearchDestination) => {
    close()
    if (item.onSelect) {
      item.onSelect()
      return
    }
    if (item.to) navigate(item.to)
  }

  const isMac =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform ?? '')

  return (
    <>
      <Tooltip
        tip={isMac ? 'Buscar en la app (⌘K)' : 'Buscar en la app (Ctrl+K)'}
        side="bottom"
        hoverOnly
      >
        <button
          type="button"
          data-tour="global-search"
          aria-label="Buscar en la aplicación"
          onClick={() => {
            setQuery('')
            setActiveIndex(0)
            setOpen(true)
          }}
          className="flex size-[38px] cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors duration-[120ms] hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
        >
          <Icon name="search" size={18} strokeWidth={1.75} />
        </button>
      </Tooltip>

      {open && (
        <ModalLayer
          className="z-[320] bg-primary-900/40 backdrop-blur-[2px] md:p-6"
          onBackdropClick={close}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Buscador rápido"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault()
                close()
              } else if (e.key === 'ArrowDown') {
                e.preventDefault()
                setActiveIndex((i) => (results.length ? (i + 1) % results.length : 0))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setActiveIndex((i) =>
                  results.length ? (i - 1 + results.length) % results.length : 0,
                )
              } else if (e.key === 'Enter' && results[activeIndex]) {
                e.preventDefault()
                pick(results[activeIndex])
              }
            }}
            className="flex max-h-[80vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xl"
          >
            <div className="border-b border-border p-3">
              <SearchField
                autoFocus
                value={query}
                placeholder="Ir a un módulo, pestaña, sección o recurso…"
                aria-label="Ir a un módulo, pestaña, sección o recurso"
                onChange={(e) => {
                  setQuery(e.target.value)
                  setActiveIndex(0)
                }}
              />
            </div>

            <div className="flex-1 overflow-y-auto p-2">
              {results.length === 0 ? (
                <EmptyState
                  icon="search"
                  title={`No existe "${query.trim()}"`}
                  description="No encontramos ningún módulo, sección, pestaña o recurso con ese nombre."
                />
              ) : (
                <ul
                  role="listbox"
                  aria-label="Resultados"
                  className="m-0 flex list-none flex-col gap-1 p-0"
                >
                  {results.map((item, idx) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={idx === activeIndex}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => pick(item)}
                        className={cn(
                          'flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors',
                          idx === activeIndex
                            ? 'bg-primary-50 text-primary'
                            : 'text-foreground hover:bg-muted',
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon name={item.icon} size={16} className="shrink-0" />
                          <span className="truncate font-medium">{item.label}</span>
                        </span>
                        <Badge tone="neutral" dot={false}>
                          {item.category}
                        </Badge>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </ModalLayer>
      )}
    </>
  )
}
