export type BackendEventType = 'vacunacion' | 'tratamiento' | 'revision' | 'cambio_estado'

export type BackendVaccineRecord = {
  id: string
  code: string
  /** Absent on older backends: a vaccination. */
  event_type?: BackendEventType
  animal: string // UUID del animal
  vaccine_name: string
  applied_at: string
  /** Optional next dose: null when none was scheduled. */
  expires_at: string | null
  /** Where the animal was on `applied_at`, filled by the backend from its location history. */
  facility?: string | null
  location?: string
  applied_by?: string | null
  batch_lot?: string
  next_dose_applied_at?: string | null
  next_dose_record?: string | null
  dose_supply?: string | null
  dose_quantity?: string | null
  dose_supply_unit?: string
  dose_quantity_used?: string | null
  dose_unit_cost?: string | null
  dose_movement?: string | null
  product_cost?: string | null
  total_cost?: string
  findings?: string
  health_status_before?: string
  health_status_after?: string
  responsible: string | null
  hours_worked?: string | number | null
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
  created_at?: string
}

/** `supply_decreased` of a create response: the stock the backend discounted. */
export type SupplyDecreased = {
  supply_id: string
  supply_name: string
  quantity_decreased: number
  remaining: number
  /** Stock unit of the discount (only on `dose_decreased`). */
  unit?: string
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
  /** Current facility (UUID) and location: the form's fallback for an event's place offline. */
  sede?: string | null
  ubicacion?: string
  /** Day it left the herd (`exited_at`): no event can be dated after it. */
  salida?: string | null
}

/** Kinds of health event; the history mixes them all. */
export type TipoEvento = 'vacunacion' | 'tratamiento' | 'revision' | 'cambio_estado'

export const TIPO_EVENTO_LABEL: Record<TipoEvento, string> = {
  vacunacion: 'Vacunación',
  tratamiento: 'Tratamiento',
  revision: 'Revisión',
  cambio_estado: 'Cambio de estado',
}

export type VacunaRecord = {
  _uuid: string // UUID del vaccine record
  id: string // code (VAC-001)
  _dirty?: boolean
  /** Absent on records built before event types: a vaccination. */
  tipo?: TipoEvento
  animalId: string // UUID del animal
  /** Vaccine or medication; empty on a review or a status change. */
  vacuna: string
  aplicada: string
  dosis: number
  unidad: string
  veterinario: string
  horas?: number | null
  /** Optional next dose: empty when none was scheduled. */
  proxima: string
  /** Facility (UUID) and location the animal was in on `aplicada`. */
  sede?: string | null
  ubicacion?: string
  aplicadaPor?: string | null
  lote?: string
  /** Real date the next dose was given (set when the following one is registered). */
  proximaAplicadaEn?: string | null
  proximaRegistro?: string | null
  /** Supply the product came out of, and how much of its stock unit it used. */
  dose_supply?: string | null
  dose_quantity?: number | null
  dose_supply_unit?: string
  dose_quantity_used?: number | null
  dose_unit_cost?: number | null
  dose_movement?: string | null
  product_cost?: number | null
  total_cost?: number | null
  hallazgos?: string
  estadoAnterior?: string
  estadoNuevo?: string
  resultado: 'exitoso' | 'reacción' | 'pendiente'
  treatment_cost?: number | null
  supply_used?: string | null
  quantity_used?: number | null
  /** The next dose (`proxima`) was already applied. Default false. */
  proximaAplicada: boolean
  /** `HH:MM` of the next dose, empty when not given. */
  proximaHora?: string
  notas?: string
  /** False once the animal left the herd: its next dose no longer alerts (see doseStatus.ts). */
  enHato?: boolean
  /** Derived from `proxima` + `proximaAplicada` with the local date (see doseStatus.ts). */
  is_expired: boolean
  is_due_soon: boolean
  createdAt?: string
}

/** Units a vaccine dose is given in: the form offers them and the import accepts only these. */
export const DOSE_UNITS = ['ml', 'cc', 'ui', 'g'] as const
