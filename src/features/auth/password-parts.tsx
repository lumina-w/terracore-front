import { Check, Eye, EyeOff, X } from 'lucide-react'
import type { ReactNode } from 'react'

import { IconButton } from '@/components/ui/icon-button'
import { cn } from '@/lib/utils'

export const AUTH_INPUT_CLASS =
  'h-11 rounded-[10px] font-medium max-md:h-12 max-md:rounded-xl max-md:text-base'

export const CARD_INPUT_CLASS = 'h-12 rounded-xl text-base font-medium'

export const CARD_BUTTON_CLASS = 'h-12 rounded-xl text-base'

export function PwRule({ ok, label }: { ok: boolean; label: string }) {
  return (
    <div className="flex items-center gap-1.5 text-xs">
      {ok ? (
        <Check size={12} className="text-success shrink-0" />
      ) : (
        <X size={12} className="text-muted-foreground shrink-0" />
      )}
      <span className={ok ? 'text-success-foreground' : 'text-muted-foreground'}>{label}</span>
    </div>
  )
}

export function PasswordToggle({ shown, onToggle }: { shown: boolean; onToggle: () => void }) {
  return (
    <IconButton
      variant="ghost"
      size="sm"
      aria-label={shown ? 'Ocultar contraseña' : 'Mostrar contraseña'}
      onClick={onToggle}
      className="-mr-2 max-md:size-11"
    >
      {shown ? <EyeOff size={16} strokeWidth={1.75} /> : <Eye size={16} strokeWidth={1.75} />}
    </IconButton>
  )
}

export function AuthShell({
  title,
  subtitle,
  badge,
  children,
}: {
  title: string
  subtitle: string
  badge?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="min-h-screen flex justify-center bg-background md:px-4 md:py-12">
      <div
        className={cn(
          'flex w-full max-w-[440px] flex-col gap-5 bg-white',
          'max-md:max-w-none max-md:px-6 max-md:pb-8 max-md:pt-16',
          'md:h-fit md:rounded-[20px] md:border md:border-border md:p-8',
          'md:shadow-[0_12px_32px_rgba(13,42,31,0.08)]',
        )}
      >
        <div className="flex flex-col items-center gap-3.5 text-center">
          <img src="/logo.png" alt="TerraCore" className="size-11" />
          {badge}
          <div className="flex flex-col gap-1.5">
            <h1 className="text-[22px] font-bold tracking-[-0.02em] text-foreground">{title}</h1>
            <p className="text-md leading-normal text-muted-foreground text-pretty">{subtitle}</p>
          </div>
        </div>
        {children}
      </div>
    </div>
  )
}
