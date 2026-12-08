import { Icon } from '@/components/ui/icon'
import { cn } from '@/lib/utils'
import type { CalBadge } from '@/components/SaludAnimal/utils'

interface VacCalCardProps {
  animalNombre: string
  vacuna: string
  badge: CalBadge
  onClick: () => void
  compact?: boolean
}

export function VacCalCard({ animalNombre, vacuna, badge, onClick, compact }: VacCalCardProps) {
  const s = {
    overdue: {
      tone: 'bg-destructive-100 border-destructive-300 text-destructive-900',
      label: 'Vencida',
    },
    today: {
      tone: 'bg-warning-100 border-warning-300 text-warning-foreground',
      label: 'Hoy',
    },
    soon: { tone: 'bg-accent-50 border-accent-100 text-accent-800', label: 'Próxima' },
    future: { tone: 'bg-info-100 border-info-300 text-info-foreground', label: 'Futura' },
  }[badge]

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      className={cn(
        'flex w-full cursor-pointer flex-col gap-0.5 rounded-lg border text-left transition-opacity hover:opacity-75',
        compact ? 'px-2 py-1.5' : 'px-3 py-2',
        s.tone,
      )}
    >
      <span className="flex min-w-0 items-center justify-between gap-1.5">
        <span
          className={cn(
            'flex min-w-0 flex-1 items-center gap-1.5 font-semibold leading-snug',
            compact ? 'text-2xs' : 'text-xs',
          )}
        >
          <Icon name="syringe" size={compact ? 11 : 14} className="shrink-0" />
          <span className="truncate">{animalNombre}</span>
        </span>
        <span
          className={cn(
            'shrink-0 rounded-pill bg-white/70 font-bold leading-none',
            compact ? 'px-1 py-0.5 text-[9px]' : 'px-1.5 py-0.5 text-[10px]',
          )}
        >
          {s.label}
        </span>
      </span>
      <span className={cn('truncate', compact ? 'text-[10px]' : 'text-2xs')}>{vacuna}</span>
    </button>
  )
}
