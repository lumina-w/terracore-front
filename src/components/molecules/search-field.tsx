import { Search } from 'lucide-react'
import React from 'react'
import { cn } from '@/lib/utils'

export type SearchFieldProps = {
  className?: string
} & React.InputHTMLAttributes<HTMLInputElement>

export const SearchField = React.forwardRef<HTMLInputElement, SearchFieldProps>(
  function SearchField({ className, ...props }, ref) {
    return (
      <label
        className={cn(
          'flex h-9 items-center gap-2 rounded-lg border border-border bg-white px-3 text-muted-foreground',
          'focus-within:border-primary focus-within:ring-[3px] focus-within:ring-ring',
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
