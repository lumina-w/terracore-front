import { Button, type ButtonProps } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'

/**
 * Shared "Importar CSV" button. The label is always visible (mobile
 * included) and the arrow points down: data comes into the app.
 */
export function ImportButton({
  children = 'Importar CSV',
  variant = 'secondary',
  ...rest
}: Omit<ButtonProps, 'iconLeft'>) {
  return (
    <Button variant={variant} iconLeft={<Icon name="arrow-down" size={15} />} {...rest}>
      {children}
    </Button>
  )
}
