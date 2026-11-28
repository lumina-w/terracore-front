import type { ReactNode } from 'react'
import { Button, type ButtonProps } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Tooltip } from '@/components/ui/info-tip'
import { useFormValidity } from '@/components/molecules/form-validity'

type ActionButtonProps = Omit<ButtonProps, 'variant' | 'iconLeft' | 'iconRight'>

/**
 * The one save button of the app, creating or editing: primary, floppy icon,
 * "Guardar cambios". Children only replace the label while a multi-step save
 * says what it is doing (the card form). When disabled, shows a tooltip
 * explaining that required fields are still missing.
 */
export function SaveButton({
  children = 'Guardar cambios',
  disabledTip = 'Faltan datos por llenar.',
  ...props
}: ActionButtonProps & { disabledTip?: ReactNode }) {
  const formValid = useFormValidity()
  const isDisabled = props.disabled === undefined ? formValid === false : Boolean(props.disabled)
  const btn = (
    <Button
      variant="primary"
      iconLeft={<Icon name="save" size={16} />}
      {...props}
      disabled={isDisabled}
    >
      {children}
    </Button>
  )
  // Keep the same button node while its enabled state changes. Swapping a tooltip
  // wrapper in and out replaces the node, which drops focus and can discard a
  // click immediately after a required field becomes valid.
  return (
    <Tooltip tip={isDisabled ? disabledTip : null} hoverOnly>
      {btn}
    </Tooltip>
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

/**
 * The one exit button of the app ("Dar de baja"): primary (green), log-out icon,
 * the same colour it has in "Más acciones". Leaving the herd is not deleting, so
 * it is never red.
 */
export function ExitButton({
  children = 'Dar de baja',
  iconSize = 16,
  ...props
}: ActionButtonProps & { iconSize?: number }) {
  return (
    <Button variant="primary" iconLeft={<Icon name="log-out" size={iconSize} />} {...props}>
      {children}
    </Button>
  )
}
