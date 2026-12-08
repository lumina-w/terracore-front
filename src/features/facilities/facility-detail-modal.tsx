import { DetailModal, DetailSection, InfoGrid, InfoTile } from '@/components/molecules/detail-modal'
import { toneChip, type Tone } from '@/components/molecules/tones'
import { Badge } from '@/components/ui/badge'
import { Icon } from '@/components/ui/icon'
import type { Location } from '@/hooks/useLocations'
import { useLocations } from '@/hooks/useLocations'
import type { Usuario } from '@/features/usuarios/types'
import { cn } from '@/lib/utils'
import { FacilityLocationCards } from '@/features/facilities/facility-locations'
import { FacilityUsers } from '@/features/facilities/facility-users'
import { FACILITY_TYPE_LABEL } from '@/features/facilities/types'
import type { Facility, FacilityType } from '@/features/facilities/types'

const TYPE_ICON: Record<FacilityType, string> = {
  farm: 'tractor',
  room: 'warehouse',
  pen: 'fence',
  other: 'shapes',
}
const TYPE_TONE: Record<FacilityType, Tone> = {
  farm: 'success',
  room: 'info',
  pen: 'accent',
  other: 'neutral',
}

/** The info modal of a facility, opened by Gestionar of its card. */
export function FacilityDetailModal({
  facility,
  users,
  canManage,
  onClose,
  onOpenLocation,
  onEdit,
  onDelete,
}: {
  facility: Facility
  users: Usuario[]
  canManage: boolean
  onClose: () => void
  onOpenLocation: (location: Location) => void
  onEdit: () => void
  onDelete: () => void
}) {
  const { locations } = useLocations(facility.id)
  return (
    <DetailModal
      icon={
        <span
          className={cn(
            'flex size-12 shrink-0 items-center justify-center rounded-xl',
            toneChip[TYPE_TONE[facility.type]],
          )}
        >
          <Icon name={TYPE_ICON[facility.type]} size={22} />
        </span>
      }
      title={facility.name}
      meta={`Sede · ${FACILITY_TYPE_LABEL[facility.type]}`}
      badge={
        <Badge tone={facility.is_active ? 'success' : 'neutral'}>
          {facility.is_active ? 'Activa' : 'Inactiva'}
        </Badge>
      }
      onClose={onClose}
      onEdit={canManage ? onEdit : undefined}
      onDelete={canManage ? onDelete : undefined}
    >
      <InfoGrid>
        <InfoTile
          icon="map-pin"
          label="Dirección"
          value={facility.address || 'Sin dirección'}
          className="col-span-2"
        />
        <InfoTile icon="map-pinned" label="Ubicaciones" value={locations.length} />
        <InfoTile icon="users" label="Usuarios con acceso" value={users.length} />
      </InfoGrid>
      <DetailSection title="Ubicaciones">
        <FacilityLocationCards facilityId={facility.id} onOpen={onOpenLocation} bare />
      </DetailSection>
      {canManage && (
        <DetailSection title="Usuarios con acceso">
          <FacilityUsers users={users} bare />
        </DetailSection>
      )}
    </DetailModal>
  )
}
