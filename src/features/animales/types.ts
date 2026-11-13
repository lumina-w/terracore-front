export type BackendAnimal = {
  id: string
  code: string
  name: string
  type: 'bovino' | 'porcino' | 'ovino' | 'caprino' | 'equino' | 'avicola' | 'otro'
  breed: string
  birth_date: string | null
  weight_kg: string | null
  health_status: 'sano' | 'enfermo' | 'en_tratamiento' | 'cuarentena' | 'fallecido'
  location: string
  facility?: string | null
  purchase_price?: string | null
  acquired_at?: string | null
  exit_reason?: ExitReason | null
  sale_value?: string | null
  exited_at?: string | null
  exit_note?: string
  health_before_exit?: string
  created_at?: string
  note?: string | null
}

/** Why an animal left the herd. It is never deleted: the exit keeps its sale in the P&L. */
export type ExitReason = 'venta' | 'muerte' | 'otro'

export const EXIT_REASON_LABEL: Record<ExitReason, string> = {
  venta: 'Venta',
  muerte: 'Muerte',
  otro: 'Otro',
}

export type Animal = {
  _uuid: string
  id: string
  nombre: string
  _dirty?: boolean
  tipo: 'Bovino' | 'Porcino' | 'Ovino' | 'Caprino' | 'Equino' | 'Avícola' | 'Otro'
  raza: string
  nacimiento: string
  peso: number
  salud: 'Saludable' | 'En tratamiento' | 'Enfermo' | 'Cuarentena' | 'Fallecido'
  ubicacion: string
  facility?: string | null
  purchase_price?: number | null
  /** Date the animal joined the herd (required on create, not before birth, not future). */
  acquired_at?: string | null
  /** Set when the animal was given de baja (all three travel together). */
  exit_reason?: ExitReason | null
  sale_value?: number | null
  exited_at?: string | null
  /** Why it left, only for the reason "otro" (required then). */
  exit_note?: string
  created_at?: string
  note?: string | null
}

/** An animal that left the herd: out of the active counts and the herd value. */
export const isExited = (a: { exit_reason?: unknown }): boolean => a.exit_reason != null
