/**
 * First-login guide of a new administrator: complete the profile, create a
 * facility, then optionally add users.
 *
 * The guide is derived, not stored: a step is done when its data exists, so it
 * disappears by itself after the required profile and facility setup. Optional
 * user setup is shown separately until the team has another member.
 */

export type OnboardingStepKey = 'profile' | 'users' | 'facility'

export interface OnboardingStep {
  key: OnboardingStepKey
  title: string
  description: string
  action: string
  /** Where the step leads: a route, or `null` for the profile dialog. */
  href: string | null
  /** The step the app cannot work without. */
  required?: boolean
  icon: string
}

export const ONBOARDING_STEPS: OnboardingStep[] = [
  {
    key: 'profile',
    title: 'Completa tu perfil',
    description: 'Tu nombre, teléfono y la empresa o finca que administras.',
    action: 'Completar perfil',
    href: null,
    required: true,
    icon: 'user',
  },
  {
    key: 'facility',
    title: 'Crea tu sede',
    description: 'Obligatoria: todo registro y toda importación se guardan en una sede.',
    action: 'Agregar sede',
    href: '/sedes?nueva=1',
    required: true,
    icon: 'map-pin',
  },
  {
    key: 'users',
    title: 'Agrega a tu equipo',
    description: 'Opcional: invita a quienes registran o consultan datos contigo.',
    action: 'Agregar usuarios',
    href: '/usuarios?invitar=1',
    icon: 'user-plus',
  },
]

export type OnboardingProgress = Record<OnboardingStepKey, boolean>

/** The `/auth/users/me/` fields that make a profile complete. */
export interface OnboardingMe {
  full_name?: string | null
  phone?: string | null
  farm_name?: string | null
}

export function profileComplete(me: OnboardingMe | null): boolean {
  if (!me) return false
  return [me.full_name, me.phone, me.farm_name].every((v) => typeof v === 'string' && v.trim())
}

/** Steps still to do, in order. */
export function pendingSteps(progress: OnboardingProgress): OnboardingStep[] {
  return ONBOARDING_STEPS.filter((s) => !progress[s.key])
}
