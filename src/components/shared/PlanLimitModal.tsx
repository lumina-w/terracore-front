import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { DialogCard } from '@/components/molecules/dialog-card'
import { getPlanDetails } from '@/lib/planRecommendation'
import { nextPlanOf, PLAN_DISPLAY_NAME } from '@/lib/plan'

export type PlanLimitKind = 'facilities' | 'users'

interface Props {
  kind: PlanLimitKind
  /** Current plan (`semilla`, `profesional`, `enterprise`, any casing). */
  plan: string
  /**
   * The plan to upgrade to, as the backend names it (`limits.<resource>.next_plan`
   * or `next_plan` of the 400 `plan_limit_reached`). `null` means there is none;
   * left out, it is derived from `plan`.
   */
  nextPlan?: string | null
  onClose: () => void
}

/**
 * Shown instead of the create form when the tenant is at the cap its plan sells
 * (sedes or usuarios): points at the next plan and at /suscripcion.
 */
export function PlanLimitModal({ kind, plan, nextPlan, onClose }: Props) {
  const navigate = useNavigate()
  const next = nextPlan === undefined ? nextPlanOf(plan) : nextPlan ? nextPlan.toUpperCase() : null
  const noun = kind === 'facilities' ? 'sedes' : 'usuarios'
  const nextName = next ? (PLAN_DISPLAY_NAME[next] ?? null) : null
  const details = next ? getPlanDetails(next) : null

  return (
    <DialogCard
      icon="lock"
      tone="orange"
      title={`Límite de ${noun} alcanzado`}
      description={
        nextName
          ? `Mejorar a ${nextName} para poder añadir más ${noun}.`
          : `Tu plan ya alcanzó el máximo de ${noun}. Escríbenos para revisar tu caso.`
      }
      ariaLabel="Límite del plan"
      onBackdropClick={onClose}
      footer={
        <>
          <Button variant="secondary" iconLeft={<Icon name="x" size={16} />} onClick={onClose}>
            Cerrar
          </Button>
          {nextName && (
            <Button
              variant="primary"
              iconLeft={<Icon name="sparkles" size={16} />}
              onClick={() => {
                onClose()
                navigate('/suscripcion')
              }}
            >
              Ver planes
            </Button>
          )}
        </>
      }
    >
      {nextName && details && (
        <div className="flex items-center gap-2.5 rounded-xl bg-muted px-3.5 py-3">
          <Icon name="bar-chart-2" size={18} strokeWidth={1.75} className="text-orange-600" />
          <div className="flex flex-col gap-0.5">
            <p className="m-0 text-md font-bold text-foreground">{nextName}</p>
            <p className="m-0 text-xs text-muted-foreground">
              {details.sedes} · {details.usuarios}
            </p>
          </div>
        </div>
      )}
    </DialogCard>
  )
}
