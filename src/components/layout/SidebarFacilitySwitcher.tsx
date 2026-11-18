import React from 'react'
import { Icon } from '@/components/ui/icon'
import { Popover, PopoverOption } from '@/components/ui/popover'
import {
  pickableFacilities,
  useActiveFacility,
  useFacilityChoice,
} from '@/context/facility-context'
import { FACILITY_TYPE_LABEL } from '@/features/facilities/types'
import { cn } from '@/lib/utils'

/**
 * The farm card at the top of the side menu, and the facility picker of the
 * desktop layout: with two or more active facilities it names the active one and
 * opens the list to switch. Without `allowAll` the list has no "Todas las
 * sedes". With nothing to choose it is the plain card.
 */
export function SidebarFacilitySwitcher({
  farmName,
  expanded,
  allowAll,
}: {
  farmName: string
  expanded: boolean
  allowAll: boolean
}) {
  const { facilityId, setFacilityId, activeFacility, facilities } = useActiveFacility()
  const hasChoice = useFacilityChoice()
  const [open, setOpen] = React.useState(false)
  const anchor = React.useRef<HTMLButtonElement>(null)
  const close = React.useCallback(() => setOpen(false), [])

  const title = hasChoice ? (activeFacility?.name ?? 'Todas las sedes') : farmName
  const pick = (id: string | null) => {
    setFacilityId(id)
    setOpen(false)
  }

  const content = (
    <>
      <span className="flex size-[30px] shrink-0 items-center justify-center rounded-md bg-sidebar-active text-accent-500">
        <Icon name="map-pin" size={16} strokeWidth={1.75} />
      </span>
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate text-sm font-semibold text-white">{title}</span>
        {hasChoice && farmName && (
          <span className="block truncate text-[11px] text-white/[.55]">{farmName}</span>
        )}
      </span>
      {hasChoice && <Icon name="chevrons-up-down" size={15} className="shrink-0 text-white/60" />}
    </>
  )
  const box = cn(
    'mx-3.5 mt-1 mb-2 flex items-center gap-2.5 rounded-xl border border-white/[.08] bg-white/5 px-3 py-2.5',
    !expanded && 'hidden',
  )

  if (!hasChoice) return <div className={box}>{content}</div>

  return (
    <>
      <button
        ref={anchor}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Sede activa: ${title}`}
        className={cn(box, 'cursor-pointer text-left transition-colors hover:bg-white/10')}
        onClick={() => setOpen((o) => !o)}
      >
        {content}
      </button>
      <Popover
        open={open}
        anchor={anchor}
        onClose={close}
        matchAnchorWidth
        role="listbox"
        ariaLabel="Sedes"
        className="rounded-xl py-1"
      >
        {(allowAll || facilityId === null) && (
          <PopoverOption icon="layers" selected={facilityId === null} onSelect={() => pick(null)}>
            Todas las sedes
          </PopoverOption>
        )}
        {pickableFacilities(facilities).map((f) => (
          <PopoverOption
            key={f.id}
            selected={f.id === facilityId}
            sub={FACILITY_TYPE_LABEL[f.type]}
            onSelect={() => pick(f.id)}
          >
            {f.name}
          </PopoverOption>
        ))}
      </Popover>
    </>
  )
}
