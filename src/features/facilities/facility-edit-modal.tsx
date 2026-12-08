import { useEffect, useState } from 'react'
import { Building2 } from 'lucide-react'
import { useTour } from '@/hooks/useTour'
import { getPrerequisiteTour } from '@/lib/prerequisiteTour'
import { FormGrid } from '@/components/molecules/form-grid'
import { InputGroup } from '@/components/molecules/input-group'
import { ModalFrame } from '@/components/molecules/modal-frame'
import { Segment, Segmented } from '@/components/molecules/segmented'
import { CustomSelect } from '@/components/shared/form-fields'
import { CancelButton, SaveButton } from '@/components/ui/action-buttons'
import { Icon } from '@/components/ui/icon'
import { Input } from '@/components/ui/input'
import { useFacilityAccessDraft } from '@/hooks/useFacilityAccessDraft'
import { useLocationsDraft } from '@/hooks/useLocationsDraft'
import { FacilityAccessPanel } from '@/features/facilities/facility-access-modal'
import { LocationsDraftEditor } from '@/features/facilities/facility-locations'
import { FACILITY_TYPES, FACILITY_TYPE_LABEL } from '@/features/facilities/types'
import type { Facility, FacilityDraft, FacilityType } from '@/features/facilities/types'

const TYPE_ICON: Record<FacilityType, string> = {
  farm: 'tractor',
  room: 'warehouse',
  pen: 'fence',
  other: 'shapes',
}
const TYPE_BY_LABEL = Object.fromEntries(
  FACILITY_TYPES.map((t) => [FACILITY_TYPE_LABEL[t], t]),
) as Record<string, FacilityType>
const TYPE_ICON_BY_LABEL = Object.fromEntries(
  FACILITY_TYPES.map((t) => [FACILITY_TYPE_LABEL[t], TYPE_ICON[t]]),
)
const STATUS_ACTIVE = 'Activa'
const STATUS_INACTIVE = 'Inactiva'
const STATUS_ICON: Record<string, string> = {
  [STATUS_ACTIVE]: 'circle-check',
  [STATUS_INACTIVE]: 'circle-pause',
}

/** Name, type, address and state of a facility: the Nueva sede form and the Datos tab. */
export function FacilityFields({
  draft,
  onChange,
}: {
  draft: FacilityDraft
  onChange: <K extends keyof FacilityDraft>(key: K, value: FacilityDraft[K]) => void
}) {
  return (
    <FormGrid>
      <InputGroup id="facility-name" label="Nombre" required size="lg">
        <Input
          autoFocus
          placeholder="Ej. Finca Santa Rosa"
          value={draft.name}
          onChange={(e) => onChange('name', (e.target as HTMLInputElement).value)}
        />
      </InputGroup>
      <InputGroup id="facility-type" label="Tipo" required size="lg">
        <CustomSelect
          value={FACILITY_TYPE_LABEL[draft.type]}
          options={FACILITY_TYPES.map((t) => FACILITY_TYPE_LABEL[t])}
          icons={TYPE_ICON_BY_LABEL}
          onChange={(label) => onChange('type', TYPE_BY_LABEL[label])}
        />
      </InputGroup>
      <InputGroup id="facility-address" label="Dirección" required size="lg">
        <Input
          iconLeft={<Icon name="map-pin" size={15} />}
          placeholder="Vereda, municipio, departamento"
          value={draft.address}
          onChange={(e) => onChange('address', (e.target as HTMLInputElement).value)}
        />
      </InputGroup>
      <InputGroup id="facility-status" label="Estado de la sede" required size="lg">
        <CustomSelect
          value={draft.is_active ? STATUS_ACTIVE : STATUS_INACTIVE}
          options={[STATUS_ACTIVE, STATUS_INACTIVE]}
          icons={STATUS_ICON}
          onChange={(v) => onChange('is_active', v === STATUS_ACTIVE)}
        />
      </InputGroup>
    </FormGrid>
  )
}

type Tab = 'datos' | 'ubicaciones' | 'accesos'

/**
 * The edit form of a facility, opened by Editar of its info modal: its data, its
 * places and who enters it, each tab kept as a draft and sent together by one
 * Guardar cambios.
 */
export function FacilityEditModal({
  facility,
  onClose,
  onSaved,
  onSaveFacility,
  onDone,
}: {
  facility: Facility
  onClose: () => void
  /** After everything was sent. */
  onSaved: () => void
  /** Sends the Datos tab; rejects with the error to show. */
  onSaveFacility: (draft: FacilityDraft) => Promise<void>
  onDone: (text: string, kind?: 'ok' | 'error') => void
}) {
  const start: FacilityDraft = {
    name: facility.name,
    type: facility.type,
    address: facility.address,
    is_active: facility.is_active,
  }
  const [tab, setTab] = useState<Tab>('datos')
  const [data, setData] = useState<FacilityDraft>(start)
  const [saving, setSaving] = useState(false)
  const locations = useLocationsDraft(facility.id)
  const access = useFacilityAccessDraft(facility.id)
  const { startSpotlight, stopTour } = useTour()

  useEffect(() => {
    const flow = getPrerequisiteTour()
    if (!flow?.needLocation) return
    const timer = window.setTimeout(() => {
      if (tab !== 'ubicaciones') {
        if (!document.querySelector('[data-tour="facility-locations-tab"]')) return
        startSpotlight?.([
          {
            element: '[data-tour="facility-locations-tab"]',
            title: 'Abre la pestaña Ubicaciones',
            icon: 'map-pin',
            position: 'bottom',
            intro:
              'Haz clic en <strong>Ubicaciones</strong> para agregar tu primera ubicación dentro de esta sede.',
          },
        ])
        return
      }
      if (locations.rows.length === 0) {
        if (!document.querySelector('[data-tour="add-location-row"]')) return
        startSpotlight?.([
          {
            element: '[data-tour="add-location-row"]',
            title: 'Agrega una ubicación',
            icon: 'map-pin',
            position: 'bottom',
            intro:
              'Escribe el nombre de la ubicación (por ejemplo, <em>Potrero 1</em>) y haz clic en <strong>Agregar</strong>.',
          },
        ])
        return
      }
      if (!document.querySelector('[data-tour="facility-save-btn"]')) return
      startSpotlight?.([
        {
          element: '[data-tour="facility-save-btn"]',
          title: 'Guarda los cambios',
          icon: 'check',
          position: 'top',
          intro: 'Haz clic en <strong>Guardar cambios</strong> para registrar la ubicación.',
        },
      ])
    }, 120)
    return () => {
      window.clearTimeout(timer)
      stopTour?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, locations.rows.length])

  const dataChanged =
    data.name.trim() !== start.name ||
    data.address.trim() !== start.address.trim() ||
    data.type !== start.type ||
    data.is_active !== start.is_active
  // A facility saved without an address has to get one before it can be saved again.
  const dataComplete = data.name.trim().length > 0 && data.address.trim().length > 0
  const dirty = dataChanged || locations.dirty || access.changes.size > 0
  const valid = dirty && (!dataChanged || dataComplete)

  const save = async () => {
    if (!valid) return
    setSaving(true)
    try {
      if (dataChanged) {
        await onSaveFacility({ ...data, name: data.name.trim(), address: data.address.trim() })
      }
      if (locations.dirty) await locations.save()
      if (access.changes.size > 0) await access.save()
      onDone(`Sede ${data.name.trim()} actualizada`)
      onSaved()
    } catch (e) {
      onDone(e instanceof Error ? e.message : String(e), 'error')
    } finally {
      setSaving(false)
    }
  }

  const mark = (on: boolean) =>
    on ? <span className="ml-1.5 size-1.5 rounded-pill bg-accent" aria-hidden /> : null

  return (
    <ModalFrame
      icon={<Building2 size={18} strokeWidth={1.75} aria-hidden />}
      title={`Editar ${facility.name}`}
      subtitle="Datos, ubicaciones y accesos de la sede. Guardar cambios guarda las tres pestañas."
      onClose={onClose}
      footer={
        <>
          <CancelButton onClick={onClose} />
          <span data-tour="facility-save-btn">
            <SaveButton disabled={!valid} loading={saving} onClick={save} />
          </span>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Segmented
          ariaLabel="Secciones de la sede"
          value={tab}
          onValueChange={(v) => setTab(v as Tab)}
          fullWidth
        >
          <Segment value="datos">Datos{mark(dataChanged)}</Segment>
          <Segment value="ubicaciones" data-tour="facility-locations-tab">
            Ubicaciones{mark(locations.dirty)}
          </Segment>
          <Segment value="accesos">Accesos{mark(access.changes.size > 0)}</Segment>
        </Segmented>
        <div key={tab} className="animate-tc-fade-up">
          {tab === 'datos' && (
            <FacilityFields
              draft={data}
              onChange={(key, value) => setData((d) => ({ ...d, [key]: value }))}
            />
          )}
          {tab === 'ubicaciones' && <LocationsDraftEditor draft={locations} />}
          {tab === 'accesos' && (
            <div className="flex flex-col gap-4">
              <FacilityAccessPanel draft={access} picker={false} />
            </div>
          )}
        </div>
      </div>
    </ModalFrame>
  )
}
