import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { DialogCard } from '@/components/molecules/dialog-card'
import { Button } from '@/components/ui/button'
import { CancelButton } from '@/components/ui/action-buttons'
import { Icon } from '@/components/ui/icon'
import { useActiveFacility } from '@/context/facility-context'
import { useRole } from '@/hooks/useRole'
import {
  FACILITY_REQUIRED_EVENT,
  writableFacilities,
  type FacilityRequiredReason,
} from '@/lib/facilityGuard'

function Dialog({ reason, onClose }: { reason: FacilityRequiredReason; onClose: () => void }) {
  const navigate = useNavigate()
  const { isAdmin } = useRole()
  const { facilities, setFacilityId } = useActiveFacility()
  const options = writableFacilities(facilities)

  if (reason === 'choose') {
    return (
      <DialogCard
        icon="map-pin"
        tone="brand"
        title="Elige una sede"
        description="Todo registro se guarda en una sede. Estás viendo todas: elige en cuál guardar y vuelve a intentarlo."
        ariaLabel="Elige una sede"
        onBackdropClick={onClose}
        footerEnd
        footer={<CancelButton onClick={onClose} />}
      >
        <div className="flex max-h-60 flex-col gap-2 overflow-y-auto">
          {options.map((f) => (
            <Button
              key={f.id}
              variant="outline"
              iconLeft={<Icon name="map-pin" size={15} />}
              className="justify-start"
              onClick={() => {
                setFacilityId(f.id)
                onClose()
              }}
            >
              {f.name}
            </Button>
          ))}
        </div>
      </DialogCard>
    )
  }

  return (
    <DialogCard
      icon="map-pin"
      tone="orange"
      title="Primero crea una sede"
      description={
        isAdmin
          ? 'Todo registro se guarda en una sede (tu finca, sala o corral). Crea la primera y vuelve a lo que estabas haciendo.'
          : 'Todo registro se guarda en una sede y todavía no hay ninguna. Pídele a un administrador que cree la primera.'
      }
      ariaLabel="Primero crea una sede"
      onBackdropClick={onClose}
      footer={
        <>
          <Button
            variant={isAdmin ? 'outline' : 'primary'}
            iconLeft={isAdmin ? undefined : <Icon name="check" size={16} />}
            onClick={onClose}
          >
            {isAdmin ? 'Ahora no' : 'Entendido'}
          </Button>
          {isAdmin && (
            <Button
              variant="primary"
              iconLeft={<Icon name="map-pin" size={16} />}
              onClick={() => {
                onClose()
                navigate('/sedes?nueva=1')
              }}
            >
              Agregar sede
            </Button>
          )}
        </>
      }
    />
  )
}

/**
 * Opens when a write is refused for lack of a facility (`lib/facilityGuard.ts`).
 * Mounted once in `AppLayout`, so every module gets the same dialog and the same
 * shortcut to create the facility, without each page wiring it.
 */
export function FacilityRequiredModal() {
  const [reason, setReason] = useState<FacilityRequiredReason | null>(null)

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ reason?: FacilityRequiredReason }>).detail
      setReason(detail?.reason === 'choose' ? 'choose' : 'none')
    }
    window.addEventListener(FACILITY_REQUIRED_EVENT, handler)
    return () => window.removeEventListener(FACILITY_REQUIRED_EVENT, handler)
  }, [])

  if (!reason) return null
  return <Dialog reason={reason} onClose={() => setReason(null)} />
}
