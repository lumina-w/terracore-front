import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { ModalFrame } from '@/components/molecules/modal-frame'
import { useOnboardingProgress } from '@/hooks/useOnboardingProgress'
import { ONBOARDING_STEPS } from '@/lib/onboarding'

interface OnboardingGuideProps {
  /** Called with `true` once the mandatory setup steps are done (or not needed). */
  onRequiredCompleteChange?: (complete: boolean) => void
}

/**
 * Blocks first use until profile and facility are complete. Optional team setup
 * is shown across the app by `TeamBanner` once required steps are done.
 */
export function OnboardingGuide({ onRequiredCompleteChange }: OnboardingGuideProps = {}) {
  const navigate = useNavigate()
  const { isAdmin, progress, requiredPending, requiredComplete } = useOnboardingProgress()

  useEffect(() => {
    onRequiredCompleteChange?.(requiredComplete)
  }, [onRequiredCompleteChange, requiredComplete])

  if (!isAdmin || !progress || requiredPending.length === 0) return null
  const done = ONBOARDING_STEPS.filter((step) => step.required && progress[step.key]).length

  return (
    <ModalFrame
      icon={<Icon name="list-checks" size={20} />}
      title="Deja lista tu cuenta"
      subtitle={`${done} de 2 pasos obligatorios completados`}
      onClose={() => {}}
      dismissible={false}
      mobile="dialog"
      size="md"
      className="md:max-w-[680px]"
    >
      <ul className="m-0 flex list-none flex-col divide-y divide-border p-0" data-tour="onboarding">
        {ONBOARDING_STEPS.map((step) => {
          const isDone = progress[step.key]
          return (
            <li key={step.key} className="flex items-center gap-3 px-5 py-3.5">
              <span
                className={
                  isDone
                    ? 'flex size-8 shrink-0 items-center justify-center rounded-pill bg-success-100 text-success-foreground'
                    : 'flex size-8 shrink-0 items-center justify-center rounded-pill bg-muted text-muted-foreground'
                }
              >
                <Icon name={isDone ? 'check' : 'circle'} size={16} />
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <p className="m-0 flex items-center gap-2 text-md font-semibold text-foreground">
                  {step.title}
                  {step.required && !isDone && <Badge tone="warning">Obligatoria</Badge>}
                </p>
                <p className="m-0 text-xs text-muted-foreground">{step.description}</p>
              </div>
              {!isDone && (
                <Button
                  variant="primary"
                  size="sm"
                  iconLeft={<Icon name={step.icon} size={14} />}
                  onClick={() =>
                    step.href
                      ? navigate(step.href, { state: { fromOnboarding: true } })
                      : window.dispatchEvent(new CustomEvent('tc:open-profile'))
                  }
                >
                  {step.action}
                </Button>
              )}
            </li>
          )
        })}
      </ul>
    </ModalFrame>
  )
}
