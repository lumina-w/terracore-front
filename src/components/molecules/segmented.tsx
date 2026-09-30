import React from 'react'
import { cn } from '@/lib/utils'

type SegmentedCtx = { value: string; onValueChange: (v: string) => void }

const Ctx = React.createContext<SegmentedCtx>({ value: '', onValueChange: () => {} })

type SegmentedProps = {
  value: string
  onValueChange: (v: string) => void
  fullWidth?: boolean
  ariaLabel?: string
  className?: string
  children: React.ReactNode
}

export function Segmented({
  value,
  onValueChange,
  fullWidth,
  ariaLabel,
  className,
  children,
}: SegmentedProps) {
  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const btns = Array.from(
      e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
    )
    const idx = btns.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'ArrowRight' && idx < btns.length - 1) btns[idx + 1].focus()
    if (e.key === 'ArrowLeft' && idx > 0) btns[idx - 1].focus()
  }

  return (
    <Ctx.Provider value={{ value, onValueChange }}>
      <div
        role="tablist"
        aria-label={ariaLabel}
        onKeyDown={handleKeyDown}
        className={cn(
          'flex items-center gap-0.5 bg-muted p-[3px] rounded-lg',
          fullWidth && 'w-full',
          className,
        )}
      >
        {children}
      </div>
    </Ctx.Provider>
  )
}

type SegmentProps = { value: string; children: React.ReactNode; disabled?: boolean }

export function Segment({ value: segValue, children, disabled }: SegmentProps) {
  const { value, onValueChange } = React.useContext(Ctx)
  const isActive = value === segValue

  return (
    <button
      type="button"
      role="tab"
      aria-selected={isActive}
      disabled={disabled}
      onClick={() => onValueChange(segValue)}
      className={cn(
        'flex h-8 flex-1 items-center justify-center gap-1.5 whitespace-nowrap px-3 text-sm font-semibold rounded-md cursor-pointer',
        'transition-all duration-[120ms] ease-[cubic-bezier(0.2,0,0.1,1)]',
        'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
        isActive
          ? 'bg-white text-foreground shadow-[0_1px_2px_rgba(13,42,31,0.08),0_0_0_1px_var(--color-border)]'
          : 'text-muted-foreground enabled:hover:text-foreground',
        disabled && 'opacity-45 cursor-not-allowed',
      )}
    >
      {children}
    </button>
  )
}
