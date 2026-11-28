import { Button, type ButtonProps } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'

/**
 * Shared "Exportar CSV" button. The label is always visible (mobile
 * included) and the arrow points up: data leaves the app. Pass
 * `disabled` when there is nothing to export, and `locked` when the plan does
 * not sell export (the lock replaces the arrow; the click opens the upgrade).
 */
export function ExportButton({
  children = 'Exportar CSV',
  variant = 'secondary',
  locked = false,
  ...rest
}: Omit<ButtonProps, 'iconLeft'> & { locked?: boolean }) {
  return (
    <Button
      variant={variant}
      iconLeft={<Icon name={locked ? 'lock' : 'arrow-up'} size={15} />}
      {...rest}
    >
      {children}
    </Button>
  )
}
