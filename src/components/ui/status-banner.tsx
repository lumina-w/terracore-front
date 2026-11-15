import React from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '@/components/ui/icon'
import { IconButton } from '@/components/ui/icon-button'
import { cn } from '@/lib/utils'

export type StatusBannerTone = 'brand' | 'warning' | 'danger'

/** `to` stays inside the app, `href` opens an outside page in a new tab, `onClick` runs an action. */
export type StatusBannerAction = {
  label: string
  icon?: string
} & (
  | { to: string; href?: never; onClick?: never }
  | { href: string; to?: never; onClick?: never }
  | { onClick: () => void; to?: never; href?: never }
)

type StatusBannerProps = {
  tone: StatusBannerTone
  icon: string
  children: React.ReactNode
  actions?: StatusBannerAction[]
  /** Shows the close button. */
  onDismiss?: () => void
}

const toneClass: Record<StatusBannerTone, string> = {
  brand: 'border-primary-100 bg-primary-50 text-primary',
  warning: 'border-warning-300 bg-warning-100 text-warning-foreground',
  danger: 'border-destructive-300 bg-destructive-100 text-destructive-900',
}

const ACTION_CLASS =
  'inline-flex items-center gap-1.5 text-xs font-semibold underline-offset-2 hover:underline cursor-pointer'

/**
 * The full-width strip under the header for account-wide states: the trial, a
 * failed charge, a missing card, the lost connection. Every such notice goes
 * through here so they share colors, spacing and how their links behave.
 */
export function StatusBanner({ tone, icon, children, actions, onDismiss }: StatusBannerProps) {
  return (
    <div
      role="status"
      className={cn(
        'flex w-full shrink-0 items-center justify-between gap-3 border-b px-4 py-2.5 text-sm',
        toneClass[tone],
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        <Icon name={icon} size={15} className="shrink-0" />
        <span>{children}</span>
      </div>
      {(actions?.length || onDismiss) && (
        <div className="flex shrink-0 items-center gap-4">
          {actions?.map((action) => {
            const content = (
              <>
                {action.icon && <Icon name={action.icon} size={14} />}
                {action.label}
              </>
            )
            return action.to ? (
              <Link key={action.label} to={action.to} className={ACTION_CLASS}>
                {content}
              </Link>
            ) : action.href ? (
              <a
                key={action.label}
                href={action.href}
                target="_blank"
                rel="noopener noreferrer"
                className={ACTION_CLASS}
              >
                {content}
              </a>
            ) : (
              <button
                key={action.label}
                type="button"
                onClick={action.onClick}
                className={ACTION_CLASS}
              >
                {content}
              </button>
            )
          })}
          {onDismiss && (
            <IconButton
              variant="ghost"
              size="sm"
              onClick={onDismiss}
              aria-label="Cerrar"
              className="text-current"
            >
              <Icon name="x" size={14} />
            </IconButton>
          )}
        </div>
      )}
    </div>
  )
}
