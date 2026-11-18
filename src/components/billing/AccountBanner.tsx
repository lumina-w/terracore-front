import { useState } from 'react'
import { StatusBanner } from '@/components/ui/status-banner'
import { accountBanner, type AccountBannerStatus } from '@/lib/accountBanner'

/** The administrator's strip for the state of the account; see `accountBanner`. */
export function AccountBanner({ status }: { status: AccountBannerStatus | null | undefined }) {
  const [dismissedKind, setDismissedKind] = useState<string | null>(null)
  const spec = accountBanner(status)

  if (!spec || spec.kind === dismissedKind) return null

  return (
    <StatusBanner
      tone={spec.tone}
      icon={spec.icon}
      actions={spec.actions}
      onDismiss={spec.dismissible ? () => setDismissedKind(spec.kind) : undefined}
    >
      {spec.message}
    </StatusBanner>
  )
}
