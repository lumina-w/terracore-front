import { Button, type ButtonProps } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'

/**
 * Shared "Exportar CSV" button. The label is always visible (mobile
 * included) and the arrow points up: data leaves the app. Pass
 * `disabled` when there is nothing to export.
 */
export function ExportButton({
  children = 'Exportar CSV',
  variant = 'secondary',
  ...rest
}: Omit<ButtonProps, 'iconLeft'>) {
  return (
    <Button variant={variant} iconLeft={<Icon name="arrow-up" size={15} />} {...rest}>
      {children}
    </Button>
  )
}
