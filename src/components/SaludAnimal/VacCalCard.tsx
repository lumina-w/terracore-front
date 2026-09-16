import { cn } from '@/lib/utils'
import type { CalBadge } from './utils'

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
      bg: 'bg-destructive-100',
      chip: 'bg-destructive-200 text-destructive-900',
      label: 'Vencida',
    },
    today: { bg: 'bg-warning-100', chip: 'bg-warning-200 text-warning-foreground', label: 'Hoy' },
    soon: { bg: 'bg-orange-50', chip: 'bg-orange-100 text-orange-700', label: 'Próxima' },
    future: { bg: 'bg-yellow-50', chip: 'bg-yellow-200 text-yellow-800', label: 'Futura' },
  }[badge]

  return (
    <button
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      className={cn(
        'text-left w-full rounded-md border border-border hover:opacity-75 transition-opacity cursor-pointer',
        compact ? 'px-2 py-1.5' : 'px-3 py-2.5',
        s.bg,
      )}
    >
      <div className="flex items-start justify-between gap-1.5 min-w-0">
        <p
          className={cn(
            'font-bold text-foreground leading-snug truncate flex-1 min-w-0',
            compact ? 'text-xs' : 'text-sm',
          )}
        >
          {animalNombre}
        </p>
        {s.label && (
          <span
            className={cn(
              'font-bold shrink-0 rounded-full leading-none',
              compact ? 'text-[9px] px-1 py-0.5' : 'text-[10px] px-1.5 py-0.5',
              s.chip,
            )}
          >
            {s.label}
          </span>
        )}
      </div>
      <p
        className={cn(
          'text-muted-foreground truncate',
          compact ? 'text-[10px] mt-0.5' : 'text-xs mt-0.5',
        )}
      >
        {vacuna}
      </p>
    </button>
  )
}
