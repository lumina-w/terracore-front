import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { ModalFrame } from '@/components/molecules/modal-frame'
import { StatusBanner } from '@/components/ui/status-banner'
import { useActiveFacility } from '@/context/facility-context'
import { useRole } from '@/hooks/useRole'
import { fetchWithAuth } from '@/services/auth'
import { getUsuarios } from '@/features/usuarios/usuariosService'
import { writableFacilities } from '@/lib/facilityGuard'
import {
  ONBOARDING_STEPS,
  profileComplete,
  type OnboardingMe,
  type OnboardingProgress,
} from '@/lib/onboarding'

/**
 * Blocks first use until profile and facility are complete. Optional team setup
 * remains as an account banner until another user exists.
 */
export function OnboardingGuide() {
  const navigate = useNavigate()
  const { isAdmin } = useRole()
  const { facilities, loading: facilitiesLoading } = useActiveFacility()
  const [me, setMe] = useState<OnboardingMe | null | undefined>(undefined)
  const [teamSize, setTeamSize] = useState<number | undefined>(undefined)

  const load = useCallback(() => {
    fetchWithAuth('/api/v1/auth/users/me/')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setMe(data))
      .catch(() => setMe(null))
    getUsuarios()
      .then((rows) => setTeamSize(rows.length))
      .catch(() => setTeamSize(undefined))
  }, [])

  useEffect(() => {
    if (!isAdmin) return
    load()
    window.addEventListener('tc:profile-updated', load)
    return () => window.removeEventListener('tc:profile-updated', load)
  }, [isAdmin, load])

  const progress = useMemo<OnboardingProgress | null>(() => {
    if (me === undefined || facilitiesLoading) return null
    return {
      profile: profileComplete(me),
      // The admin is one of the users: a team of one still has to add people.
      users: (teamSize ?? 0) > 1,
      facility: writableFacilities(facilities).length > 0,
    }
  }, [me, teamSize, facilities, facilitiesLoading])

  if (!isAdmin || !progress) return null
  const requiredPending = ONBOARDING_STEPS.filter((s) => s.required && !progress[s.key])
  const usersPending = !progress.users
  if (requiredPending.length === 0) {
    return usersPending ? (
      <StatusBanner
        tone="brand"
        icon="users"
        actions={[{ label: 'Agregar usuarios', to: '/usuarios?invitar=1', icon: 'user-plus' }]}
      >
        Agrega al menos una persona a tu equipo.
      </StatusBanner>
    ) : null
  }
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
                      ? navigate(step.href)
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
