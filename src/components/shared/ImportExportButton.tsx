import React from 'react'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { DialogCard } from '@/components/molecules/dialog-card'
import { ModalCloseButton } from '@/components/molecules/modal-close'
import { ImportButton } from '@/components/shared/ImportButton'
import { ExportButton } from '@/components/shared/ExportButton'
import { Tooltip } from '@/components/ui/info-tip'

/**
 * One orange "Importar/Exportar" button for a module that offers both (the plans
 * that sell export). It opens a modal with Exportar CSV (`secondary`, left) and
 * Importar CSV (`primary`, right) in two columns; a pick closes the modal before
 * running the action.
 */
export function ImportExportButton({
  onImport,
  onExport,
  importDisabled,
  importDisabledTip,
  exportDisabled,
  exportLocked,
  className,
}: {
  onImport: () => void
  onExport: () => void
  importDisabled?: boolean
  importDisabledTip?: string
  exportDisabled?: boolean
  /** The plan does not sell export: the option shows a lock and `onExport` opens the upgrade. */
  exportLocked?: boolean
  className?: string
}) {
  const [open, setOpen] = React.useState(false)
  const close = React.useCallback(() => setOpen(false), [])
  const pick = (action: () => void) => () => {
    setOpen(false)
    action()
  }

  return (
    <>
      <Button
        variant="secondary"
        aria-haspopup="dialog"
        aria-expanded={open}
        iconLeft={<Icon name="arrow-down-up" size={15} />}
        className={className}
        onClick={() => setOpen(true)}
      >
        Importar/Exportar
      </Button>
      {open && (
        <DialogCard
          portal
          icon="arrow-down-up"
          tone="orange"
          title="Importar o exportar"
          description="Elige si quieres importar registros desde un archivo CSV o exportar los actuales."
          ariaLabel="Importar o exportar"
          onBackdropClick={close}
          footerEnd
          footer={<ModalCloseButton onClick={close} />}
        >
          <div className="grid grid-cols-2 gap-2">
            <ExportButton
              variant="secondary"
              fullWidth
              disabled={exportDisabled}
              locked={exportLocked}
              onClick={pick(onExport)}
            />
            {(() => {
              const importBtn = (
                <ImportButton
                  variant="primary"
                  fullWidth
                  disabled={importDisabled}
                  onClick={pick(onImport)}
                >
                  Importar CSV
                </ImportButton>
              )
              if (importDisabled && importDisabledTip) {
                return (
                  <Tooltip tip={importDisabledTip} className="w-full">
                    {importBtn}
                  </Tooltip>
                )
              }
              return importBtn
            })()}
          </div>
        </DialogCard>
      )}
    </>
  )
}
