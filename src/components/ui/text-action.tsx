import { cn } from '@/lib/utils'

interface TextActionProps {
  onClick: () => void
  children: React.ReactNode
  icon?: React.ReactNode
  className?: string
}

export function TextAction({ onClick, children, icon, className }: TextActionProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1.5 text-sm font-semibold text-accent cursor-pointer',
        'hover:text-accent-hover',
        className,
      )}
    >
      {icon}
      {children}
    </button>
  )
}
