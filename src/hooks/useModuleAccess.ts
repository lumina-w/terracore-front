import { isProfessionalOrEnterprise } from '@/lib/plan'
import { showsAnimals, showsCrops } from '@/lib/operation'
import { useTenantStatus } from './useTenantStatus'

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
}

export function useModuleAccess(): ModuleAccess {
  const status = useTenantStatus()

  if (status === null) {
    return {
      animals: true,
      crops: true,
      supplies: true,
      healthAnimals: true,
      production: true,
      dashboard: true,
      tools: true,
      finance: true,
      facilities: true,
      csvImport: true,
      csvExport: true,
    }
  }

  const isProfOrEnterprise = isProfessionalOrEnterprise(status.plan)

  // Access follows the plan being tried, never the trial itself: a trial of
  // Profesional gets what Profesional sells, and a trial of Semilla is short of
  // Tools and Facilities because Semilla does not include them. This mirrors how
  // Finanzas already resolves its tabs, from `plan_level` alone.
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
    tools: isProfOrEnterprise,
    // Finance and CSV import are open to every plan: the backend gates them by
    // role (IsAdminRole) and trims the payload by plan_level, so the frontend
    // hiding them only removed the part each plan is entitled to see.
    finance: true,
    // Export is the half of CSV that Semilla does not buy, so it needs its own
    // key: reusing `csvImport` would take import away from the plan that is
    // entitled to it. The backend agrees (IsProfessionalOrEnterprise on the
    // export endpoints), so this only stops the button from reaching a 403.
    csvExport: isProfOrEnterprise,
    // Multiple facilities and per-user facility permissions are sold as a
    // Profesional feature, so the whole module is hidden below that plan.
    facilities: isProfOrEnterprise,
    csvImport: true,
  }
}

export default useModuleAccess
