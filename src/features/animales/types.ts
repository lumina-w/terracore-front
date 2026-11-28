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
  age?: string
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
  edad?: string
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

/** Age from the birth date in years, months, weeks and days (e.g. "2 años, 3 meses, 1 semana, 4 días"). */
export function animalAge(birth: string, today: string): string {
  if (!birth) return '-'
  const [by, bm, bd] = birth.slice(0, 10).split('-').map(Number)
  const [ty, tm, td] = today.slice(0, 10).split('-').map(Number)
  if (!by || !bm || !bd || !ty || !tm || !td) return '-'

  const birthDate = new Date(Date.UTC(by, bm - 1, bd))
  const refDate = new Date(Date.UTC(ty, tm - 1, td))
  if (refDate <= birthDate) return '0 días'

  const addMonths = (y: number, m: number, d: number, delta: number) => {
    const total = m - 1 + delta
    const ny = y + Math.floor(total / 12)
    const nm = ((total % 12) + 12) % 12
    const lastDay = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate()
    return new Date(Date.UTC(ny, nm, Math.min(d, lastDay)))
  }

  let totalMonths = (ty - by) * 12 + (tm - bm)
  let anchor = addMonths(by, bm, bd, totalMonths)
  if (anchor > refDate) {
    totalMonths -= 1
    anchor = addMonths(by, bm, bd, totalMonths)
  }

  const years = Math.floor(totalMonths / 12)
  const months = totalMonths % 12
  const remDays = Math.round((refDate.getTime() - anchor.getTime()) / 86_400_000)
  const weeks = Math.floor(remDays / 7)
  const days = remDays % 7

  const parts: string[] = []
  if (years) parts.push(`${years} ${years === 1 ? 'año' : 'años'}`)
  if (months) parts.push(`${months} ${months === 1 ? 'mes' : 'meses'}`)
  if (weeks) parts.push(`${weeks} ${weeks === 1 ? 'semana' : 'semanas'}`)
  if (days) parts.push(`${days} ${days === 1 ? 'día' : 'días'}`)
  return parts.length > 0 ? parts.join(', ') : '0 días'
}

/** Age in years with decimals, the value the Edad column sorts and filters by. */
export function animalAgeYears(birth: string, today: string): number | null {
  if (!birth) return null
  const ms = new Date(today + 'T12:00:00').getTime() - new Date(birth + 'T12:00:00').getTime()
  return Math.round((ms / (365.25 * 86_400_000)) * 10) / 10
}
