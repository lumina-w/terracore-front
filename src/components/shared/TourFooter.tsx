import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { ModalCloseButton } from '@/components/molecules/modal-close'

/**
 * The footer of the guided tour's tooltip, with the app's own buttons in the order of a modal
 * footer: Cerrar on the left, then Anterior (outline) and Siguiente (primary), which turns into
 * "¡Empezar!" on the last step. intro.js keeps its own buttons, hidden; each of these clicks
 * the matching one, so the tour keeps intro.js's behaviour (callbacks, completion) as is.
 */
export function TourFooter({
  isFirst,
  isLast,
  onClose,
  onPrev,
  onNext,
}: {
  isFirst: boolean
  isLast: boolean
  onClose: () => void
  onPrev: () => void
  onNext: () => void
}) {
  return (
    <div className="flex items-center gap-2">
      <ModalCloseButton onClick={onClose} className="mr-auto" />
      {!isFirst && (
        <Button variant="outline" iconLeft={<Icon name="arrow-left" size={16} />} onClick={onPrev}>
          Anterior
        </Button>
      )}
      {isLast ? (
        <Button iconLeft={<Icon name="check" size={16} />} onClick={onNext}>
          ¡Empezar!
        </Button>
      ) : (
        <Button iconLeft={<Icon name="arrow-right" size={16} />} onClick={onNext}>
          Siguiente
        </Button>
      )}
    </div>
  )
}
