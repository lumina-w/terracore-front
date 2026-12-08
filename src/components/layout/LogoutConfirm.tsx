import { Button } from '@/components/ui/button'
import { CancelButton } from '@/components/ui/action-buttons'
import { Icon } from '@/components/ui/icon'
import { logoutWarning } from '@/components/layout/useNavSession'

/**
 * The sign-out confirmation of both menus (`SidebarNav`, `MobileNav`), so they offer
 * the same choice. A password session (`keepable`) signs out keeping the device's data
 * or, for a shared device, wiping it; a Google one only confirms the wipe.
 */
export function LogoutConfirm({
  keepable,
  pending,
  onCancel,
  onSignOut,
}: {
  keepable: boolean
  pending: number
  onCancel: () => void
  onSignOut: (options?: { wipe?: boolean }) => void
}) {
  const signOutButton = (wipe: boolean) => (
    <Button
      variant="danger-solid"
      className="flex-1"
      iconLeft={<Icon name="log-out" size={16} />}
      onClick={() => onSignOut(wipe ? { wipe: true } : undefined)}
    >
      Cerrar sesión
    </Button>
  )

  if (!keepable) {
    return (
      <>
        <p className="text-sm text-foreground">{logoutWarning()}</p>
        <div className="flex gap-2">
          <CancelButton className="flex-1" onClick={onCancel} />
          {signOutButton(true)}
        </div>
      </>
    )
  }

  return (
    <>
      <p className="text-sm text-foreground">
        Tus datos se quedan en este dispositivo y podrás volver a entrar sin internet. Si otras
        personas usan este dispositivo, cierra sesión y bórralo.
        {pending > 0 &&
          ` Si lo borras, se pierden ${pending} ${pending === 1 ? 'cambio' : 'cambios'} sin sincronizar.`}
      </p>
      <div className="flex flex-wrap gap-2">
        <CancelButton className="flex-1" onClick={onCancel} />
        <Button
          variant="danger"
          className="flex-1 whitespace-nowrap"
          iconLeft={<Icon name="trash-2" size={16} />}
          onClick={() => onSignOut({ wipe: true })}
        >
          Cerrar y borrar este dispositivo
        </Button>
        {signOutButton(false)}
      </div>
    </>
  )
}
