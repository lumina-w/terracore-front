import type { StatusBannerAction, StatusBannerTone } from '@/components/ui/status-banner'
import { fmtLongDate } from '@/lib/dates'
import { isTrialReadOnly, trialNeedsCard, type TrialFields } from '@/lib/trial'

const PRECIOS_URL = 'https://terracoreapp.co/#precios'

export type AccountBannerStatus = TrialFields & {
  is_trial: boolean
  trial_ends_at: string | null
  days_remaining: number | null
}

export type AccountBannerSpec = {
  /** Which state it speaks for; tests and the dismiss memory key on it. */
  kind:
    | 'past_due'
    | 'trial_read_only'
    | 'trial_ended'
    | 'trial_last_days_no_card'
    | 'trial_no_card'
    | 'trial_last_days'
    | 'trial'
  tone: StatusBannerTone
  icon: string
  message: string
  actions: StatusBannerAction[]
  dismissible: boolean
}

const ADD_CARD: StatusBannerAction = {
  label: 'Agregar tarjeta',
  icon: 'credit-card',
  to: '/suscripcion',
}
const SEE_PLANS: StatusBannerAction = {
  label: 'Ver planes',
  icon: 'external-link',
  href: PRECIOS_URL,
}
const UPGRADE: StatusBannerAction = { label: 'Mejorar plan', icon: 'sparkles', to: '/suscripcion' }

/** "hoy", "en 1 día", "en 5 días". */
function endsIn(days: number): string {
  if (days <= 0) return 'hoy'
  return `en ${days} día${days === 1 ? '' : 's'}`
}

/** "queda 1 día", "quedan 5 días". */
function left(days: number): string {
  return days === 1 ? 'queda 1 día' : `quedan ${days} días`
}

/**
 * The one strip an administrator sees under the header for the state of the
 * account, or null. At most one at a time, picked by what the admin can do about
 * it: a failed charge first, then a trial that ended, then a running trial,
 * which asks for the card when there is none.
 *
 * An inactive account gets nothing here while its trial runs or after it was
 * cancelled: `BlockedScreen` speaks for it. Once its trial ended, the
 * full-screen block covers the app, and this strip is what is left on
 * /suscripcion, the one screen that block steps aside for.
 */
export function accountBanner(
  status: AccountBannerStatus | null | undefined,
): AccountBannerSpec | null {
  if (!status) return null

  if (status.billing_status === 'past_due') {
    return {
      kind: 'past_due',
      tone: 'danger',
      icon: 'triangle-alert',
      message:
        'Tu último cobro falló. Tu cuenta quedó en solo lectura hasta que actualices tu tarjeta.',
      actions: [{ label: 'Actualizar tarjeta', icon: 'credit-card', to: '/suscripcion' }],
      dismissible: false,
    }
  }

  if (!status.is_trial) {
    // A backend that has not dated the trial yet still says it needs a card.
    if (!trialNeedsCard(status)) return null
    return {
      kind: 'trial_no_card',
      tone: 'brand',
      icon: 'credit-card',
      message: 'Agrega tu tarjeta para seguir usando TerraCore cuando termine tu prueba gratuita.',
      actions: [ADD_CARD],
      dismissible: false,
    }
  }

  if (status.trial_expired) {
    if (isTrialReadOnly(status)) {
      return {
        kind: 'trial_read_only',
        tone: 'danger',
        icon: 'clock',
        message:
          'Tu prueba gratuita terminó y tu cuenta quedó en solo lectura: puedes consultar tus datos, pero no registrar cambios hasta que actives un plan.',
        actions: [
          status.has_payment_method
            ? { label: 'Ver suscripción', icon: 'credit-card', to: '/suscripcion' }
            : ADD_CARD,
          SEE_PLANS,
        ],
        dismissible: false,
      }
    }
    return {
      kind: 'trial_ended',
      tone: 'danger',
      icon: 'clock',
      message:
        'Tu prueba gratuita terminó. Elige un plan o ingresa tu código de licencia para seguir usando TerraCore.',
      actions: [SEE_PLANS],
      dismissible: false,
    }
  }

  if (!status.active) return null

  const days = status.days_remaining
  const lastDays = days !== null && days <= 7

  if (trialNeedsCard(status)) {
    if (lastDays) {
      return {
        kind: 'trial_last_days_no_card',
        tone: days <= 3 ? 'danger' : 'warning',
        icon: 'clock',
        message: `Tu prueba gratuita vence ${endsIn(days)}. Agrega tu tarjeta para seguir usando TerraCore sin interrupciones.`,
        actions: [ADD_CARD],
        dismissible: false,
      }
    }
    return {
      kind: 'trial_no_card',
      tone: 'brand',
      icon: 'credit-card',
      message: status.trial_ends_at
        ? `Tu prueba gratuita termina el ${fmtLongDate(status.trial_ends_at)}${days !== null ? ` (${left(days)})` : ''}. Agrega tu tarjeta para seguir usando TerraCore cuando termine.`
        : 'Agrega tu tarjeta para seguir usando TerraCore cuando termine tu prueba gratuita.',
      actions: [ADD_CARD],
      dismissible: false,
    }
  }

  if (lastDays) {
    return {
      kind: 'trial_last_days',
      tone: 'warning',
      icon: 'clock',
      message: `Tu prueba gratuita vence ${endsIn(days)}. Cuando termine, tu plan se cobra a la tarjeta que registraste.`,
      actions: [UPGRADE],
      dismissible: false,
    }
  }

  return {
    kind: 'trial',
    tone: 'brand',
    icon: 'clock',
    message:
      days !== null
        ? `Estás en tu prueba gratuita: te ${left(days)} con acceso completo a los módulos de tu plan.`
        : 'Estás en tu prueba gratuita, con acceso completo a los módulos de tu plan.',
    actions: [UPGRADE],
    dismissible: true,
  }
}
