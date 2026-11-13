import { Button, type ButtonProps } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'

type ActionButtonProps = Omit<ButtonProps, 'variant' | 'iconLeft' | 'iconRight'>

/**
 * The one save button of the app, creating or editing: primary, floppy icon,
 * "Guardar cambios". Children only replace the label while a multi-step save
 * says what it is doing (the card form).
 */
export function SaveButton({ children = 'Guardar cambios', ...props }: ActionButtonProps) {
  return (
    <Button variant="primary" iconLeft={<Icon name="save" size={16} />} {...props}>
      {children}
    </Button>
  )
}

/**
 * The one delete button of the app: danger, trash icon, "Eliminar" unless it names what goes.
 * `solid` is the confirm button of a destructive dialog (red fill).
 */
export function DeleteButton({
  children = 'Eliminar',
  solid = false,
  ...props
}: ActionButtonProps & { solid?: boolean }) {
  return (
    <Button
      variant={solid ? 'danger-solid' : 'danger'}
      iconLeft={<Icon name="trash-2" size={16} />}
      {...props}
    >
      {children}
    </Button>
  )
}

/** The one cancel button of the app: outline, x icon, "Cancelar". */
export function CancelButton({ children = 'Cancelar', ...props }: ActionButtonProps) {
  return (
    <Button variant="outline" iconLeft={<Icon name="x" size={16} />} {...props}>
      {children}
    </Button>
  )
}
