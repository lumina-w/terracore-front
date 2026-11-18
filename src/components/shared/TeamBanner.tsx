import { StatusBanner } from '@/components/ui/status-banner'
import { useOnboardingProgress } from '@/hooks/useOnboardingProgress'

/**
 * Account-wide strip prompting the administrator to invite at least one team
 * member once the mandatory profile and facility setup are complete.
 */
export function TeamBanner() {
  const { isAdmin, progress, requiredPending, teamLoaded } = useOnboardingProgress()

  if (!isAdmin || !progress || requiredPending.length > 0 || !teamLoaded || progress.users) {
    return null
  }

  return (
    <StatusBanner
      tone="brand"
      icon="users"
      actions={[{ label: 'Agregar usuarios', to: '/usuarios?invitar=1', icon: 'user-plus' }]}
    >
      Agrega al menos una persona a tu equipo.
    </StatusBanner>
  )
}
