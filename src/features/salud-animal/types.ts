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
  /**
   * The `Vacuna` supply the server took the applied dose from when it created
   * the record, and how much: what a delete gives back. Null when it took
   * nothing; absent on a backend from before the server discounted the dose.
   */
  dose_supply?: string | null
  dose_quantity_used?: string | null
}

/** `supply_decreased` of a create response: the stock the backend discounted. */
export type SupplyDecreased = {
  supply_id: string
  supply_name: string
  quantity_decreased: number
  remaining: number
}

/**
 * `dose_decreased` of a create response: what the backend did with the applied
 * dose and the `Vacuna` supply named like the vaccine. `discounted: false`
 * comes with the reason: `insufficient_stock` (the record was saved, nothing
 * was taken, the user must be told) or `same_supply` (that supply is the
 * record's own `supply_used`, already discounted once). No block at all means
 * no supply matched, or a backend that does not discount the dose.
 */
export type DoseDecreased = {
  supply_id: string
  supply_name: string
  discounted: boolean
  reason?: string
  quantity_decreased?: number
  remaining?: number
  available?: number
  requested?: number
  unit?: string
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
  proxima: string // obligatorio, nunca "—"
  resultado: 'exitoso' | 'reacción' | 'pendiente'
  treatment_cost?: number | null
  supply_used?: string | null
  quantity_used?: number | null
  /** The next dose (`proxima`) was already applied. Default false. */
  proximaAplicada: boolean
  /** Derived from `proxima` + `proximaAplicada` with the local date (see doseStatus.ts). */
  is_expired: boolean
  is_due_soon: boolean
}
