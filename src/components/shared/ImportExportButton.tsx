import React from 'react'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Popover } from '@/components/ui/popover'
import { ImportButton } from '@/components/shared/ImportButton'
import { ExportButton } from '@/components/shared/ExportButton'

/**
 * One orange "Importar/Exportar" button for a module that offers both (the plans
 * that sell export). It opens a menu with the shared Importar and Exportar
 * buttons in green outline; a pick closes the menu before running the action.
 */
export function ImportExportButton({
  onImport,
  onExport,
  exportDisabled,
  className,
}: {
  onImport: () => void
  onExport: () => void
  exportDisabled?: boolean
  className?: string
}) {
  const [open, setOpen] = React.useState(false)
  const buttonRef = React.useRef<HTMLButtonElement>(null)
  const close = React.useCallback(() => setOpen(false), [])
  const pick = (action: () => void) => () => {
    setOpen(false)
    action()
  }

  return (
    <>
      <Button
        variant="secondary"
        aria-haspopup="true"
        aria-expanded={open}
        iconLeft={<Icon name="arrow-down-up" size={15} />}
        className={className}
        onClick={(e) => {
          buttonRef.current = e.currentTarget
          setOpen((o) => !o)
        }}
      >
        Importar/Exportar
      </Button>
      <Popover
        open={open}
        anchor={buttonRef}
        onClose={close}
        align="center"
        matchAnchorWidth
        ariaLabel="Importar o exportar"
        className="rounded-xl p-2"
      >
        <div className="flex flex-col gap-2">
          <ImportButton variant="outline-primary" fullWidth onClick={pick(onImport)} />
          <ExportButton
            variant="outline-primary"
            fullWidth
            disabled={exportDisabled}
            onClick={pick(onExport)}
          />
        </div>
      </Popover>
    </>
  )
}
