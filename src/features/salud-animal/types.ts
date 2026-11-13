export type BackendVaccineRecord = {
  id: string
  code: string
  animal: string // UUID del animal
  vaccine_name: string
  applied_at: string
  expires_at: string
  responsible: string
  result: 'exitoso' | 'reaccion' | 'pendiente'
  dose: string | null
  unit: string
  is_expired?: boolean
  is_due_soon?: boolean
  /** The next dose (`expires_at`) was already given. Absent on older backends. */
  next_dose_applied?: boolean
  treatment_cost?: string | null
  supply_used?: string | null
  quantity_used?: string | null
  /** `HH:MM:SS` of the next dose, or null. Absent on older backends. */
  expires_time?: string | null
  notes?: string
}

/** `supply_decreased` of a create response: the stock the backend discounted. */
export type SupplyDecreased = {
  supply_id: string
  supply_name: string
  quantity_decreased: number
  remaining: number
}

export type AnimalSimple = {
  _uuid: string
  id: string // code (BOV-043)
  nombre: string
  especie: string
  raza: string
  estado: string // health_status mapeado
}

export type VacunaRecord = {
  _uuid: string // UUID del vaccine record
  id: string // code (VAC-001)
  _dirty?: boolean
  animalId: string // UUID del animal
  vacuna: string
  aplicada: string
  dosis: number
  unidad: string
  veterinario: string
  proxima: string // obligatorio, nunca "-"
  resultado: 'exitoso' | 'reacción' | 'pendiente'
  treatment_cost?: number | null
  supply_used?: string | null
  quantity_used?: number | null
  /** The next dose (`proxima`) was already applied. Default false. */
  proximaAplicada: boolean
  /** `HH:MM` of the next dose, empty when not given. */
  proximaHora?: string
  notas?: string
  /** Derived from `proxima` + `proximaAplicada` with the local date (see doseStatus.ts). */
  is_expired: boolean
  is_due_soon: boolean
}

/** Units a vaccine dose is given in: the form offers them and the import accepts only these. */
export const DOSE_UNITS = ['ml', 'cc', 'ui', 'g'] as const
