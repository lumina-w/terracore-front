import { cn } from '@/lib/utils'

export type AvatarProps = {
  initials: string
  shape?: 'square' | 'round'
  tone?: 'light' | 'brand' | 'danger'
  size?: 32 | 36 | 40
  className?: string
}

const toneClass = {
  light: 'bg-primary-50 text-primary',
  brand: 'bg-primary-600 text-white',
  danger: 'bg-destructive-100 text-destructive-900',
}

const sizeClass = { 32: 'size-8', 36: 'size-9', 40: 'size-10' }

export function Avatar({
  initials,
  shape = 'square',
  tone = 'light',
  size = 36,
  className,
}: AvatarProps) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center text-xs font-bold',
        shape === 'round' ? 'rounded-pill' : 'rounded-lg',
        toneClass[tone],
        sizeClass[size],
        className,
      )}
    >
      {initials}
    </span>
  )
}
