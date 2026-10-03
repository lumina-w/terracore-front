/**
 * First-login guide of a new administrator: complete the profile, add users,
 * create the facility. The facility is the one that is mandatory (nothing can be
 * saved without it), so it is flagged as such, but the three are shown in the
 * order a person would do them.
 *
 * The guide is derived, not stored: a step is done when its data exists, so it
 * disappears by itself once the account is set up. Only "hide the guide" is
 * remembered, per user, in localStorage.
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
}

export const ONBOARDING_STEPS: OnboardingStep[] = [
  {
    key: 'profile',
    title: 'Completa tu perfil',
    description: 'Tu nombre, teléfono y la empresa o finca que administras.',
    action: 'Completar perfil',
    href: null,
  },
  {
    key: 'users',
    title: 'Agrega a tu equipo',
    description: 'Invita a quienes registran o consultan datos contigo.',
    action: 'Agregar usuarios',
    href: '/usuarios?invitar=1',
  },
  {
    key: 'facility',
    title: 'Crea tu sede',
    description: 'Obligatoria: todo registro y toda importación se guardan en una sede.',
    action: 'Crear sede',
    href: '/sedes?nueva=1',
    required: true,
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

const DISMISS_PREFIX = 'tc_onboarding_hidden'

export function isGuideHidden(userId: string | null): boolean {
  try {
    return localStorage.getItem(`${DISMISS_PREFIX}:${userId ?? ''}`) === 'true'
  } catch {
    return false
  }
}

export function hideGuide(userId: string | null): void {
  try {
    localStorage.setItem(`${DISMISS_PREFIX}:${userId ?? ''}`, 'true')
  } catch {
    // Not remembered: the guide comes back next visit, which is harmless.
  }
}
