import type React from 'react'
import { EmptyState } from '@/components/molecules/empty-state'
import { useRole } from '@/hooks/useRole'
import { UpgradeAction } from '@/components/shared/UpgradeAction'

/**
 * What a section the plan does not include shows in its place: what it does, a
 * line built from the tenant's own data when there is one, and the way up.
 * Only an admin can change the plan, so the rest are told to ask one.
 */
export function LockedFeature({
  title,
  description,
  teaser,
  plan = 'profesional',
}: {
  title: string
  description: string
  /** A sentence from the tenant's records ("Tienes 12 lotes..."); left out when there is nothing to count. */
  teaser?: string | null
  plan?: 'profesional' | 'enterprise'
}) {
  const { isAdmin } = useRole()
  const hint: React.ReactNode = (
    <>
      {description}
      {teaser && <span className="mt-2 block font-medium text-foreground">{teaser}</span>}
      {!isAdmin && (
        <span className="mt-2 block">Pídele al administrador de tu cuenta que lo active.</span>
      )}
    </>
  )
  return (
    <EmptyState
      icon="lock"
      title={title}
      description={hint}
      action={isAdmin ? <UpgradeAction plan={plan} /> : undefined}
    />
  )
}

/**
 * The one-line version, for a figure inside a card or modal that the plan does not
 * include: says what the next plan adds and, to an admin, the way up.
 */
export function LockedLine({
  text,
  plan = 'profesional',
}: {
  text: string
  plan?: 'profesional' | 'enterprise'
}) {
  const { isAdmin } = useRole()
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
      {text}
      {isAdmin && <UpgradeAction plan={plan} variant="text" />}
    </span>
  )
}
