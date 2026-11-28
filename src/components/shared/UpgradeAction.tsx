import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { TextAction } from '@/components/ui/text-action'
import {
  PLAN_DISPLAY_NAME,
  PROFESSIONAL_WAITLIST_URL,
  isPlanSellable,
  isPlanWaitlisted,
} from '@/lib/plan'

/**
 * The way up to a plan the tenant does not have: Suscripción while the plan is for
 * sale, the waitlist form while Profesional is announced but not sold yet
 * (`SELLABLE_PLANS`), nothing when neither applies. There is no trial of a paid
 * plan: the trial is Semilla's, so this never offers one.
 */
export function UpgradeAction({
  plan,
  variant = 'button',
}: {
  plan: 'profesional' | 'enterprise'
  /** `text` for a line of copy (`TextAction`), `button` for a panel (`Button`). */
  variant?: 'button' | 'text'
}) {
  const navigate = useNavigate()
  const name = PLAN_DISPLAY_NAME[plan.toUpperCase()]
  const waitlisted = isPlanWaitlisted(plan)
  if (!waitlisted && !isPlanSellable(plan)) return null

  const label = waitlisted ? `Unirme a la lista de espera de ${name}` : `Ver plan ${name}`
  const iconName = waitlisted ? 'list-plus' : 'sparkles'
  const href = waitlisted ? PROFESSIONAL_WAITLIST_URL : undefined
  const onClick = waitlisted ? undefined : () => navigate('/suscripcion')

  if (variant === 'text') {
    return (
      <TextAction href={href} onClick={onClick} icon={<Icon name={iconName} size={14} />}>
        {label}
      </TextAction>
    )
  }
  return (
    <Button href={href} onClick={onClick} iconLeft={<Icon name={iconName} size={16} />}>
      {label}
    </Button>
  )
}
