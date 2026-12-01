import { useState } from 'react'
import { DialogCard } from '@/components/molecules/dialog-card'
import { SearchField } from '@/components/molecules/search-field'
import { CancelButton } from '@/components/ui/action-buttons'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { IconButton } from '@/components/ui/icon-button'
import { Tooltip } from '@/components/ui/info-tip'
import {
  pickableFacilities,
  useActiveFacility,
  useFacilityChoice,
} from '@/context/facility-context'
import { FACILITY_TYPE_LABEL } from '@/features/facilities/types'
import { cn } from '@/lib/utils'

const ALL_LABEL = 'Todas las sedes'

/** The company name in the app header, hidden on a phone where the header has no room. */
export function HeaderCompanyName({ name, className }: { name?: string; className?: string }) {
  if (!name) return null
  return (
    <p
      title={name}
      className={cn(
        'hidden max-w-[220px] truncate text-sm font-semibold text-foreground sm:block',
        className,
      )}
    >
      {name}
    </p>
  )
}

/**
 * The active facility as an icon in the header toolbar. With two or more active
 * facilities it opens a dialog to switch between them (plus "Todas las sedes" when
 * `allowAll`, or while it is the current scope); with one it is disabled and the
 * tooltip names it; with none it is not rendered.
 */
export function HeaderFacilityPicker({ allowAll = true }: { allowAll?: boolean }) {
  const { facilityId, setFacilityId, facilities, loading } = useActiveFacility()
  const hasChoice = useFacilityChoice()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const pickable = loading ? [] : pickableFacilities(facilities)
  const sole = !hasChoice && pickable.length === 1 ? pickable[0] : null
  if (!hasChoice && !sole) return null

  const current = sole ?? pickable.find((f) => f.id === facilityId) ?? null
  const tip = sole
    ? `Sede: ${sole.name}. Tu cuenta tiene una sola sede activa.`
    : `Sede: ${current?.name ?? ALL_LABEL}`

  const showAll = allowAll || facilityId === null
  const searchable = pickable.length > 8
  const q = query.trim().toLowerCase()
  const listed = q ? pickable.filter((f) => f.name.toLowerCase().includes(q)) : pickable

  const close = () => {
    setOpen(false)
    setQuery('')
  }
  const choose = (id: string | null) => {
    setFacilityId(id)
    close()
  }
  const option = (id: string | null, label: string, sub?: string) => {
    const active = id === facilityId
    return (
      <Button
        key={id ?? 'all'}
        variant={active ? 'outline-primary' : 'outline'}
        iconLeft={<Icon name={active ? 'check' : id ? 'map-pin' : 'layers'} size={15} />}
        className="justify-start"
        aria-current={active || undefined}
        onClick={() => choose(id)}
      >
        <span className="min-w-0 truncate">{label}</span>
        {sub && <span className="ml-auto text-xs font-normal text-muted-foreground">{sub}</span>}
      </Button>
    )
  }

  return (
    <>
      <Tooltip tip={tip} side="bottom" hoverOnly>
        <IconButton
          variant="ghost"
          size="lg"
          data-tour="facility"
          aria-label="Sede activa"
          aria-haspopup="dialog"
          disabled={!hasChoice}
          onClick={() => setOpen(true)}
        >
          <Icon name="map-pin" size={18} strokeWidth={1.75} />
        </IconButton>
      </Tooltip>
      {open && (
        <DialogCard
          icon="map-pin"
          tone="brand"
          title="Elige la sede"
          description="La app muestra los datos de la sede que elijas."
          ariaLabel="Elige la sede"
          onBackdropClick={close}
          footerEnd
          footer={<CancelButton onClick={close} />}
        >
          {searchable && (
            <SearchField
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar sede…"
              aria-label="Buscar sede"
            />
          )}
          <div className="flex max-h-72 flex-col gap-2 overflow-y-auto">
            {showAll && !q && option(null, ALL_LABEL)}
            {listed.map((f) => option(f.id, f.name, FACILITY_TYPE_LABEL[f.type]))}
          </div>
        </DialogCard>
      )}
    </>
  )
}
