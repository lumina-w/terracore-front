import { Button, type ButtonProps } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'

/**
 * Shared "Importar CSV o Excel" button. The label is always visible (mobile
 * included) and the icon is a document with an up arrow: a file goes into the app.
 */
export function ImportButton({
  children = 'Importar CSV o Excel',
  variant = 'secondary',
  ...rest
}: Omit<ButtonProps, 'iconLeft'>) {
  return (
    <Button variant={variant} iconLeft={<Icon name="file-up" size={15} />} {...rest}>
      {children}
    </Button>
  )
}
