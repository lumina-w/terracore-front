export type BackendAnimal = {
  id: string
  code: string
  name: string
  type: 'bovino' | 'porcino' | 'ovino' | 'caprino' | 'equino' | 'avicola' | 'otro'
  breed: string
  sex?: AnimalSexBackend | ''
  species?: string
  purposes?: string[]
  mother?: string | null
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

export type AnimalSexBackend = 'macho' | 'hembra'

export const ANIMAL_SEXOS = ['Macho', 'Hembra'] as const
export type AnimalSexo = (typeof ANIMAL_SEXOS)[number]

/** Why an animal left the herd. It is never deleted: the exit keeps its sale in the P&L. */
export type ExitReason = 'venta' | 'muerte' | 'beneficio' | 'otro'

export const EXIT_REASON_LABEL: Record<ExitReason, string> = {
  venta: 'Venta',
  muerte: 'Muerte',
  // Slaughter: its meat is recorded as a production batch linked to the animal.
  beneficio: 'Beneficio',
  otro: 'Otro',
}

export type Animal = {
  _uuid: string
  id: string
  nombre: string
  _dirty?: boolean
  tipo: 'Bovino' | 'Porcino' | 'Ovino' | 'Caprino' | 'Equino' | 'Avícola' | 'Otro'
  raza: string
  /** Empty only on animals saved before the field existed. */
  sexo?: AnimalSexo | ''
  /** Species inside the type where it matters (aves: Gallina, Codorniz...). */
  especie?: string
  /** Productive purposes (`leche`, `huevos_consumo`...); empty when not marked. */
  finalidades?: string[]
  /** Id of the mother, for an animal born in the herd. */
  madre?: string | null
  /** Import only: the ID of a mother on an earlier row of the same file (no id yet). */
  madreCode?: string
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
  health_before_exit?: string
  created_at?: string
  note?: string | null
}

/** An animal that left the herd: out of the active counts and the herd value. */
export const isExited = (a: { exit_reason?: unknown }): boolean => a.exit_reason != null

/** Age from the birth date, in words: "2 años", "5 meses", "12 días". */
export function animalAge(birth: string, today: string): string {
  if (!birth) return '-'
  const b = new Date(birth + 'T12:00:00')
  const t = new Date(today + 'T12:00:00')
  let months = (t.getFullYear() - b.getFullYear()) * 12 + (t.getMonth() - b.getMonth())
  if (t.getDate() < b.getDate()) months--
  if (months >= 24) return `${Math.floor(months / 12)} años`
  if (months >= 1) return `${months} ${months === 1 ? 'mes' : 'meses'}`
  const days = Math.max(0, Math.round((t.getTime() - b.getTime()) / 86_400_000))
  return `${days} ${days === 1 ? 'día' : 'días'}`
}

/** Age in years with decimals, the value the Edad column sorts and filters by. */
export function animalAgeYears(birth: string, today: string): number | null {
  if (!birth) return null
  const ms = new Date(today + 'T12:00:00').getTime() - new Date(birth + 'T12:00:00').getTime()
  return Math.round((ms / (365.25 * 86_400_000)) * 10) / 10
}
