import type { MouseEvent } from 'react'
import { cn } from '@/lib/utils'

interface TextActionProps {
  /** Omitted when `href` is given. */
  onClick?: (e: MouseEvent<HTMLElement>) => void
  /** Renders a link instead of a button; one that leaves the app opens in a new tab. */
  href?: string
  children: React.ReactNode
  icon?: React.ReactNode
  /** `accent` on light surfaces; `inverse` (soft white) over the dark green of the sign-in screens. */
  tone?: 'accent' | 'inverse'
  size?: 'xs' | 'sm'
  className?: string
  disabled?: boolean
  id?: string
  'aria-expanded'?: boolean
  'aria-controls'?: string
}

const toneClass = {
  accent: 'font-semibold text-accent hover:text-accent-hover',
  inverse: 'text-white/70 hover:text-white',
}

/** The text link that acts: a button by default, or a link with `href`. */
export function TextAction({
  onClick,
  href,
  children,
  icon,
  tone = 'accent',
  size = 'sm',
  className,
  disabled,
  id,
  'aria-expanded': ariaExpanded,
  'aria-controls': ariaControls,
}: TextActionProps) {
  const classes = cn(
    'inline-flex items-center gap-1.5 cursor-pointer transition-colors',
    size === 'xs' ? 'text-xs gap-1' : 'text-sm',
    toneClass[tone],
    'disabled:cursor-wait disabled:opacity-60',
    className,
  )
  if (href) {
    const external = /^https?:/.test(href)
    return (
      <a
        id={id}
        href={href}
        onClick={onClick}
        aria-expanded={ariaExpanded}
        aria-controls={ariaControls}
        className={classes}
        {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      >
        {icon}
        {children}
      </a>
    )
  }
  return (
    <button
      id={id}
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-expanded={ariaExpanded}
      aria-controls={ariaControls}
      className={classes}
    >
      {icon}
      {children}
    </button>
  )
}
