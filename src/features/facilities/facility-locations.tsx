import { useState } from 'react'
import { MapPinned, Trash2 } from 'lucide-react'
import { DetailModal, DetailSection, InfoGrid, InfoTile } from '@/components/molecules/detail-modal'
import { InputGroup } from '@/components/molecules/input-group'
import { toneChip } from '@/components/molecules/tones'
import { LOCATION_MODULES, totalOf, usageOf, useLocationUsage } from '@/hooks/useLocationUsage'
import { cn } from '@/lib/utils'
import { ModalFrame } from '@/components/molecules/modal-frame'
import { Notice } from '@/components/molecules/notice'
import { Button } from '@/components/ui/button'
import { CancelButton, SaveButton } from '@/components/ui/action-buttons'
import { Icon } from '@/components/ui/icon'
import { IconButton } from '@/components/ui/icon-button'
import { Input } from '@/components/ui/input'
import { useLocations, type Location } from '@/hooks/useLocations'
import type { DraftLocation, LocationsDraft } from '@/hooks/useLocationsDraft'
import { CustomSelect } from '@/components/shared/form-fields'
import type { Facility } from '@/features/facilities/types'

/** The places of one facility, as mini cards on its card. */
export function FacilityLocationCards({
  facilityId,
  onOpen,
  bare = false,
}: {
  facilityId: string
  onOpen: (location: Location) => void
  /** Without its own heading, inside a section that already has one. */
  bare?: boolean
}) {
  const { locations } = useLocations(facilityId)
  const usage = useLocationUsage(facilityId)
  return (
    <div className="flex flex-col gap-2.5">
      {!bare && <span className="tc-eyebrow">Ubicaciones ({locations.length})</span>}
      {locations.length === 0 ? (
        <p className="m-0 rounded-lg bg-background px-3 py-2.5 text-xs text-muted-foreground">
          Sin ubicaciones en esta sede.
        </p>
      ) : (
        <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-3">
          {locations.map((l) => {
            const total = totalOf(usageOf(usage, l.name))
            return (
              <li key={l.id}>
                <button
                  type="button"
                  onClick={() => onOpen(l)}
                  className="flex w-full flex-col gap-1.5 rounded-lg border border-border bg-background px-3 py-2.5 text-left transition-colors hover:border-primary hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-foreground">
                    <Icon name="map-pin" size={14} className="shrink-0 text-primary" />
                    <span className="truncate">{l.name}</span>
                  </span>
                  <span className="text-2xs text-muted-foreground">
                    {total === 0
                      ? 'Sin registros'
                      : `${total} ${total === 1 ? 'registro' : 'registros'}`}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/** The info modal of one place: what it holds per module, and its actions. */
export function LocationDetailModal({
  facility,
  location,
  canManage,
  onClose,
  onEdit,
  onDelete,
  onManage,
}: {
  facility: Facility
  location: Location
  canManage: boolean
  onClose: () => void
  onEdit: () => void
  onDelete: () => void
  onManage: () => void
}) {
  const usage = usageOf(useLocationUsage(facility.id), location.name)
  const total = totalOf(usage)
  return (
    <DetailModal
      icon={
        <span
          className={cn(
            'flex size-12 shrink-0 items-center justify-center rounded-xl',
            toneChip.primary,
          )}
        >
          <Icon name="map-pin" size={22} />
        </span>
      }
      title={location.name}
      meta={`Ubicación · ${facility.name}`}
      onClose={onClose}
      moreActions={
        canManage ? [{ label: 'Cambiar sede', icon: 'map-pinned', onClick: onManage }] : undefined
      }
      onEdit={canManage ? onEdit : undefined}
      onDelete={canManage ? onDelete : undefined}
    >
      <DetailSection title={`Registros en esta ubicación (${total})`}>
        <InfoGrid>
          {LOCATION_MODULES.map((m) => (
            <InfoTile key={m.key} icon={m.icon} label={m.label} value={usage[m.key]} />
          ))}
        </InfoGrid>
      </DetailSection>
      <Notice tone="info" icon={<Icon name="info" size={16} className="shrink-0" />}>
        Renombrar una ubicación la cambia en todos los registros que la usan. Eliminarla solo la
        quita de la lista: los registros conservan el nombre que tenían.
      </Notice>
    </DetailModal>
  )
}

/** Rename one place. */
export function LocationEditModal({
  location,
  taken,
  onCancel,
  onSave,
}: {
  location: Location
  taken: (name: string, exceptId: string) => boolean
  onCancel: () => void
  onSave: (name: string) => Promise<void>
}) {
  const [draft, setDraft] = useState(location.name)
  const [saving, setSaving] = useState(false)
  const trimmed = draft.trim()
  const duplicate = trimmed.length > 0 && taken(trimmed, location.id)
  const valid = trimmed.length > 0 && trimmed !== location.name && !duplicate
  return (
    <ModalFrame
      size="sm"
      icon={<MapPinned size={18} strokeWidth={1.75} aria-hidden />}
      title={`Editar ${location.name}`}
      subtitle="El nuevo nombre se aplica a todos los registros de esta ubicación."
      onClose={onCancel}
      footer={
        <>
          <CancelButton onClick={onCancel} />
          <SaveButton
            disabled={!valid}
            loading={saving}
            onClick={async () => {
              if (!valid) return
              setSaving(true)
              try {
                await onSave(trimmed)
              } finally {
                setSaving(false)
              }
            }}
          />
        </>
      }
    >
      <InputGroup
        id="location-name"
        label="Nombre"
        required
        error={duplicate ? 'Ya existe una ubicación con ese nombre.' : undefined}
      >
        <Input
          autoFocus
          value={draft}
          onChange={(e) => setDraft((e.target as HTMLInputElement).value)}
        />
      </InputGroup>
    </ModalFrame>
  )
}

/** One place in the Ubicaciones tab: rename or mark it for deletion. */
function DraftRow({ row, draft }: { row: DraftLocation; draft: LocationsDraft }) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(row.name)
  const trimmed = value.trim()
  const duplicate = trimmed.length > 0 && draft.taken(trimmed, row.key)

  if (editing) {
    return (
      <li className="flex flex-col gap-1.5 rounded-lg border border-border p-2.5">
        <div className="flex items-center gap-2">
          <Input
            autoFocus
            aria-label={`Nuevo nombre de ${row.name}`}
            value={value}
            onChange={(e) => setValue((e.target as HTMLInputElement).value)}
          />
          <IconButton
            variant="ghost"
            size="sm"
            title="Listo"
            aria-label="Listo"
            disabled={!trimmed || duplicate}
            onClick={() => draft.renameRow(row, trimmed) && setEditing(false)}
          >
            <Icon name="check" size={15} />
          </IconButton>
          <IconButton
            variant="ghost"
            size="sm"
            title="Descartar"
            aria-label="Descartar"
            onClick={() => {
              setValue(row.name)
              setEditing(false)
            }}
          >
            <Icon name="undo-2" size={15} />
          </IconButton>
        </div>
        {duplicate && (
          <span className="text-xs text-destructive">Ya existe una ubicación con ese nombre.</span>
        )}
      </li>
    )
  }

  return (
    <li
      className={cn(
        'flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2',
        row.removed && 'bg-destructive-100/40',
      )}
    >
      <span className="flex min-w-0 flex-col">
        <span
          className={cn(
            'flex min-w-0 items-center gap-1.5 text-sm font-semibold text-foreground',
            row.removed && 'line-through text-muted-foreground',
          )}
        >
          <Icon name="map-pin" size={14} className="shrink-0 text-primary" />
          <span className="truncate">{row.name}</span>
          {(row.id === null || row.renamedFrom || row.removed) && (
            <span className="size-1.5 shrink-0 rounded-pill bg-accent" title="Cambio sin guardar" />
          )}
        </span>
        <span className="text-2xs text-muted-foreground">
          {row.removed
            ? 'Se eliminará al guardar'
            : row.id === null
              ? 'Nueva, se agregará al guardar'
              : row.renamedFrom
                ? `Antes: ${row.renamedFrom}`
                : ' '}
        </span>
      </span>
      <span className="flex items-center gap-1">
        {!row.removed && (
          <IconButton
            variant="ghost"
            size="sm"
            title="Renombrar"
            aria-label={`Renombrar ${row.name}`}
            onClick={() => {
              setValue(row.name)
              setEditing(true)
            }}
          >
            <Icon name="pencil" size={14} />
          </IconButton>
        )}
        <IconButton
          variant="ghost"
          size="sm"
          title={row.removed ? 'Deshacer' : 'Eliminar'}
          aria-label={row.removed ? `Deshacer eliminar ${row.name}` : `Eliminar ${row.name}`}
          className={row.removed ? undefined : 'text-destructive hover:text-destructive-900'}
          onClick={() => draft.toggleRemove(row)}
        >
          {row.removed ? (
            <Icon name="undo-2" size={14} />
          ) : (
            <Trash2 size={14} strokeWidth={1.75} aria-hidden />
          )}
        </IconButton>
      </span>
    </li>
  )
}

/** The Ubicaciones tab of a facility's Gestionar modal, over a draft saved with the rest. */
export function LocationsDraftEditor({ draft }: { draft: LocationsDraft }) {
  const [value, setValue] = useState('')
  const trimmed = value.trim()
  const duplicate = trimmed.length > 0 && draft.taken(trimmed)
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2" data-tour="add-location-row">
          <Input
            aria-label="Nueva ubicación"
            placeholder="Ej. Potrero 1"
            value={value}
            onChange={(e) => setValue((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && draft.add(trimmed)) {
                e.preventDefault()
                setValue('')
              }
            }}
          />
          <Button
            variant="outline"
            size="md"
            disabled={!trimmed || duplicate}
            iconLeft={<Icon name="plus" size={15} />}
            onClick={() => draft.add(trimmed) && setValue('')}
          >
            Agregar
          </Button>
        </div>
        {duplicate && (
          <span className="text-xs text-destructive">Ya existe una ubicación con ese nombre.</span>
        )}
      </div>
      {draft.rows.length === 0 ? (
        <p className="m-0 rounded-lg bg-background px-3 py-2.5 text-sm text-muted-foreground">
          Sin ubicaciones en esta sede.
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {draft.rows.map((r) => (
            <DraftRow key={r.key} row={r} draft={draft} />
          ))}
        </ul>
      )}
      <Notice tone="info" icon={<Icon name="info" size={16} className="shrink-0" />}>
        Renombrar una ubicación la cambia en todos los registros que la usan. Eliminarla solo la
        quita de la lista: los registros conservan el nombre que tenían.
      </Notice>
    </div>
  )
}

/** Move one place to another facility; its records go with it. */
export function LocationMoveModal({
  location,
  from,
  facilities,
  onCancel,
  onSave,
}: {
  location: Location
  from: Facility
  facilities: Facility[]
  onCancel: () => void
  onSave: (facilityId: string) => Promise<void>
}) {
  const records = totalOf(usageOf(useLocationUsage(from.id), location.name))
  const targets = facilities.filter((f) => f.id !== from.id && f.is_active)
  const [target, setTarget] = useState('')
  const [saving, setSaving] = useState(false)
  const picked = targets.find((f) => f.name === target)
  return (
    <ModalFrame
      size="sm"
      icon={<MapPinned size={18} strokeWidth={1.75} aria-hidden />}
      title={`Gestionar ${location.name}`}
      subtitle={`Cambia esta ubicación de ${from.name} a otra sede.`}
      onClose={onCancel}
      footer={
        <>
          <CancelButton onClick={onCancel} />
          <SaveButton
            disabled={!picked}
            loading={saving}
            onClick={async () => {
              if (!picked) return
              setSaving(true)
              try {
                await onSave(picked.id)
              } finally {
                setSaving(false)
              }
            }}
          />
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <InputGroup id="location-facility" label="Nueva sede" required>
          <CustomSelect
            id="location-facility"
            value={target}
            placeholder={targets.length ? 'Seleccionar sede' : 'No hay otra sede activa'}
            disabled={targets.length === 0}
            options={targets.map((f) => f.name)}
            onChange={setTarget}
          />
        </InputGroup>
        <Notice tone="warning" icon={<Icon name="truck" size={16} className="shrink-0" />}>
          {records === 0
            ? 'Esta ubicación no tiene registros: solo cambia la lista de cada sede.'
            : `Sus ${records} ${records === 1 ? 'registro pasa' : 'registros pasan'} a la nueva sede. Los animales quedan con el cambio en su historial de ubicación desde hoy.`}
        </Notice>
      </div>
    </ModalFrame>
  )
}
