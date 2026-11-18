import { Search } from 'lucide-react'
import React from 'react'
import { cn } from '@/lib/utils'

export type SearchFieldProps = {
  className?: string
  /**
   * `toolbar` is the search box of a list's `ListPanelHeader`, the same size in
   * every module (full width on a phone, 280px from `lg`); `inline` (default)
   * fits inside a menu or a filter.
   */
  variant?: 'inline' | 'toolbar'
} & React.InputHTMLAttributes<HTMLInputElement>

const TOOLBAR =
  'max-lg:w-full lg:w-[280px] lg:h-10 max-md:h-12 max-md:rounded-xl max-md:px-3.5 max-md:[&_input]:text-base'

export const SearchField = React.forwardRef<HTMLInputElement, SearchFieldProps>(
  function SearchField({ className, variant = 'inline', ...props }, ref) {
    return (
      <label
        className={cn(
          'flex h-9 items-center gap-2 rounded-lg border border-border bg-white px-3 text-muted-foreground',
          'focus-within:border-primary focus-within:ring-[3px] focus-within:ring-ring',
          variant === 'toolbar' && TOOLBAR,
          className,
        )}
      >
        <Search size={16} strokeWidth={1.75} aria-hidden />
        <input
          ref={ref}
          type="search"
          className="min-w-0 flex-1 border-none bg-transparent text-sm text-foreground outline-none placeholder:text-placeholder"
          {...props}
        />
      </label>
    )
  },
)
