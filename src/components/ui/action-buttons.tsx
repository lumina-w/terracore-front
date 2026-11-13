import { Button, type ButtonProps } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'

type ActionButtonProps = Omit<ButtonProps, 'variant' | 'iconLeft' | 'iconRight'>

/**
 * The one save button of every form: primary, floppy icon, "Guardar cambios".
 * A create form passes its own label as children ("Guardar animal").
 */
export function SaveButton({ children = 'Guardar cambios', ...props }: ActionButtonProps) {
  return (
    <Button variant="primary" iconLeft={<Icon name="save" size={16} />} {...props}>
      {children}
    </Button>
  )
}

/** The one delete button of the app: danger, trash icon, "Eliminar" unless it names what goes. */
export function DeleteButton({ children = 'Eliminar', ...props }: ActionButtonProps) {
  return (
    <Button variant="danger" iconLeft={<Icon name="trash-2" size={16} />} {...props}>
      {children}
    </Button>
  )
}

/** The one cancel button of the app: secondary, x icon, "Cancelar". */
export function CancelButton({ children = 'Cancelar', ...props }: ActionButtonProps) {
  return (
    <Button variant="secondary" iconLeft={<Icon name="x" size={16} />} {...props}>
      {children}
    </Button>
  )
}
