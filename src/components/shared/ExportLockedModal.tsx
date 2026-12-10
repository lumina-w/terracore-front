import { DialogCard } from '@/components/molecules/dialog-card'
import { ModalCloseButton } from '@/components/molecules/modal-close'
import { useRole } from '@/hooks/useRole'
import { UpgradeAction } from '@/components/shared/UpgradeAction'

/** What "Exportar CSV" opens on a plan that does not sell export (Semilla). */
export function ExportLockedModal({ onClose }: { onClose: () => void }) {
  const { isAdmin } = useRole()
  return (
    <DialogCard
      portal
      icon="lock"
      tone="orange"
      title="Exportar a CSV es parte de Profesional"
      description={
        isAdmin
          ? 'Descarga tus registros en CSV para tu contador, tu banco o tus propias hojas de cálculo.'
          : 'Descarga tus registros en CSV para tu contador, tu banco o tus propias hojas de cálculo. Pídele al administrador de tu cuenta que lo active.'
      }
      ariaLabel="Exportar a CSV"
      onBackdropClick={onClose}
      footer={
        <>
          <ModalCloseButton onClick={onClose} />
          {isAdmin && <UpgradeAction plan="profesional" />}
        </>
      }
    />
  )
}
