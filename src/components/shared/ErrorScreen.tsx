import { Icon } from '@/components/ui/icon'
import { Button } from '@/components/ui/button'

interface ErrorScreenProps {
  message?: string
  onRetry?: () => void
}

export function ErrorScreen({ message, onRetry }: ErrorScreenProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-4 py-24 px-6 text-center">
      <div className="w-12 h-12 rounded-full bg-destructive-100 flex items-center justify-center">
        <Icon name="triangle-alert" size={22} className="text-destructive-700" />
      </div>
      <div>
        <p className="text-base font-semibold text-foreground">Error al cargar los datos</p>
        {message && <p className="text-sm text-muted-foreground mt-1">{message}</p>}
      </div>
      {onRetry && (
        <Button
          variant="secondary"
          size="md"
          iconLeft={<Icon name="refresh-cw" size={14} />}
          onClick={onRetry}
        >
          Reintentar
        </Button>
      )}
    </div>
  )
}
