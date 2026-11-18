import { Eye, EyeOff } from 'lucide-react'
import { IconButton } from '@/components/ui/icon-button'

/** Eye button that goes inside `Input`'s `iconRight` to show or hide a password. */
export function PasswordToggle({ shown, onToggle }: { shown: boolean; onToggle: () => void }) {
  return (
    <IconButton
      variant="ghost"
      size="sm"
      aria-label={shown ? 'Ocultar contraseña' : 'Mostrar contraseña'}
      onClick={onToggle}
      className="-mr-2 max-md:size-11"
    >
      {shown ? <EyeOff size={16} strokeWidth={1.75} /> : <Eye size={16} strokeWidth={1.75} />}
    </IconButton>
  )
}
