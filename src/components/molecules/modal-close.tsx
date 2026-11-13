import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'

/** The footer button of a modal that only shows information (a detail view). */
export function ModalCloseButton({
  onClick,
  className,
}: {
  onClick: () => void
  className?: string
}) {
  return (
    <Button
      variant="secondary"
      iconLeft={<Icon name="x" size={16} />}
      onClick={onClick}
      className={className}
    >
      Cerrar
    </Button>
  )
}
