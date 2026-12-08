import { isProfessionalOrEnterprise } from '@/lib/plan'
import { showsAnimals, showsCrops } from '@/lib/operation'
import { useTenantStatus, type TenantStatus } from '@/hooks/useTenantStatus'

export type ModuleAccess = {
  animals: boolean
  crops: boolean
  supplies: boolean
  healthAnimals: boolean
  production: boolean
  dashboard: boolean
  tools: boolean
  finance: boolean
  facilities: boolean
  csvImport: boolean
  csvExport: boolean
  /** The Proveedores catalog of Finanzas (Profesional up): Insumos links its Proveedor to it. */
  suppliers: boolean
  /** The plan is known and does not sell CSV export: "Exportar CSV" shows with a lock. Left out reads as not locked. */
  csvExportLocked?: boolean
  /** Profit per batch, animal and crop (Rentabilidad, the result of an animal's exit): Profesional up. Left out reads as closed. */
  profitability?: boolean
  /** False while the plan is unknown; `PlanRoute` does not redirect on a guess. */
  planKnown?: boolean
}

/**
 * What each plan and operation type unlocks, in one place: the route guards
 * (`useModuleAccess`) and the bottom menu (`AppLayout`) both call it, so they
 * cannot disagree.
 *
 * `status === null` means the plan is not known yet (first load, or a cold
 * start offline with nothing saved). The operation-type modules stay visible so
 * a slow request does not blank the menu, but the two things the plan sells,
 * Herramientas and CSV export, stay closed: showing them to a Semilla tenant
 * that is offline is exactly the bug this guards against. The last known plan
 * is read from `lib/statusCache.ts`, so this only happens before the very
 * first successful status request.
 */
export function computeModuleAccess(
  status: Pick<TenantStatus, 'plan' | 'operation_type' | 'tools_enabled'> | null,
): ModuleAccess {
  if (status === null) {
    return {
      animals: true,
      crops: true,
      supplies: true,
      healthAnimals: true,
      production: true,
      dashboard: true,
      tools: false,
      finance: true,
      facilities: true,
      csvImport: true,
      csvExport: false,
      suppliers: false,
      profitability: false,
      planKnown: false,
    }
  }

  const isProfOrEnterprise = isProfessionalOrEnterprise(status.plan)

  // Access follows the plan being tried, never the trial itself: a trial of
  // Profesional gets what Profesional sells, and a trial of Semilla is short of
  // Tools because Semilla does not include them. This mirrors how Finanzas
  // already resolves its tabs, from `plan_level` alone.
  return {
    // What the tenant produces, a separate axis from the plan: an agrícola
    // tenant loses Animales at any plan level, and Salud Animal goes with it,
    // since a vaccine record hangs off an animal and the screen would be an
    // empty shell without them.
    animals: showsAnimals(status.operation_type),
    healthAnimals: showsAnimals(status.operation_type),
    crops: showsCrops(status.operation_type),
    supplies: true,
    production: true,
    dashboard: true,
    // Herramientas is sold from Profesional up: the backend answers 403
    // `module_not_available` on /inventory/tools/ for Semilla
    // (`IsProfessionalOrEnterprise` in core/permissions.py).
    // The server says it in `tools_enabled`; a status saved before that field
    // existed falls back to the plan.
    tools: typeof status.tools_enabled === 'boolean' ? status.tools_enabled : isProfOrEnterprise,
    // Finance and CSV import are open to every plan. CSV import is gated by
    // role in the backend (IsAdminRole on the import actions). Finance is not:
    // every role reads it, writing needs operator or admin, and the payload is
    // trimmed by plan_level. So /finanzas has no role guard, and the tabs hide
    // their write actions through useRole instead.
    finance: true,
    // Export is the half of CSV that Semilla does not buy, so it needs its own
    // key: reusing `csvImport` would take import away from the plan that is
    // entitled to it. The backend agrees (IsProfessionalOrEnterprise on the
    // export endpoints), so this only stops the button from reaching a 403.
    csvExport: isProfOrEnterprise,
    csvExportLocked: !isProfOrEnterprise,
    // Sedes has no plan gate on the backend (`back/facilities/views.py`):
    // Semilla is entitled to 1 facility, Profesional to 5, Enterprise to no
    // cap. The module stays open at every plan; `limits.facilities` of
    // /billing/status/ is what actually varies, on the "Nueva sede" button.
    facilities: true,
    csvImport: true,
    // Same gate as the Proveedores tab (`tabs.ts`) and the backend's 403 below Profesional.
    suppliers: isProfOrEnterprise,
    // Same gate as the Rentabilidad tab and the backend's profitability endpoints.
    profitability: isProfOrEnterprise,
  }
}

export function useModuleAccess(): ModuleAccess {
  return computeModuleAccess(useTenantStatus())
}

export default useModuleAccess
