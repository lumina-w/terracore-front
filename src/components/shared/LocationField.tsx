import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { CustomSelect } from '@/components/shared/form-fields'
import { FormField } from '@/components/molecules/form-modal'
import { IconButton } from '@/components/ui/icon-button'
import { Tooltip } from '@/components/ui/info-tip'
import { TextAction } from '@/components/ui/text-action'
import { Icon } from '@/components/ui/icon'
import { useLocations } from '@/hooks/useLocations'
import { useToast } from '@/hooks/useToast'

/**
 * The Ubicación of a form: the places registered in the record's facility
 * (shared by Animales, Cultivos, Insumos and Producción), with a search box
 * and a `+` button above the list to add a new location in the selected facility.
 * A value that is not in the catalog yet (a record saved before it existed) is
 * still offered, so editing never loses it.
 */
export function LocationField({
  id,
  facility,
  value,
  onChange,
  required = true,
  disabled = false,
  hint,
  error,
  label = 'Ubicación',
}: {
  id: string
  facility: string | null | undefined
  value: string
  onChange: (name: string) => void
  required?: boolean
  disabled?: boolean
  hint?: React.ReactNode
  error?: React.ReactNode
  label?: string
}) {
  const { locations, ensure } = useLocations(facility ?? undefined)
  const [adding, setAdding] = useState(false)
  const showToast = useToast()
  const [draft, setDraft] = useState('')
  const names = locations.map((l) => l.name)
  if (value && !names.some((n) => n.toLowerCase() === value.toLowerCase())) names.unshift(value)

  const save = async () => {
    if (!facility || !draft.trim()) return
    const existed = locations.some((l) => l.name.toLowerCase() === draft.trim().toLowerCase())
    try {
      const name = await ensure(facility, draft)
      onChange(name)
      setDraft('')
      setAdding(false)
      if (!existed) showToast(`Ubicación ${name} agregada`)
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e), 'error')
    }
  }

  return (
    <FormField
      id={id}
      label={label}
      required={required}
      hint={!facility ? 'Elige primero la sede.' : hint}
      error={error}
    >
      {adding ? (
        <div className="flex items-center gap-2">
          <Input
            id={id}
            autoFocus
            placeholder="Ej.: Gallinero 2, Potrero 1"
            value={draft}
            maxLength={255}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void save()
              }
              if (e.key === 'Escape') setAdding(false)
            }}
          />
          <Tooltip tip="La ubicación se agrega en la sede seleccionada" hoverOnly>
            <TextAction icon={<Icon name="map-pin-plus" size={14} />} onClick={() => void save()}>
              Agregar
            </TextAction>
          </Tooltip>
          <IconButton
            type="button"
            variant="ghost"
            size="sm"
            aria-label="Cancelar"
            onClick={() => {
              setDraft('')
              setAdding(false)
            }}
          >
            <Icon name="x" size={14} />
          </IconButton>
        </div>
      ) : (
        <CustomSelect
          id={id}
          value={value}
          options={names}
          placeholder={names.length ? 'Seleccionar ubicación' : 'Sin ubicaciones en esta sede'}
          disabled={disabled || !facility}
          invalid={!!error}
          searchable
          searchPlaceholder="Buscar ubicación…"
          headerAction={
            facility
              ? (query, close) => (
                  <Tooltip tip="La ubicación se agrega en la sede seleccionada" hoverOnly>
                    <IconButton
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label="Agregar ubicación"
                      onClick={() => {
                        if (query.trim()) setDraft(query.trim())
                        close()
                        setAdding(true)
                      }}
                    >
                      <Icon name="plus" size={16} />
                    </IconButton>
                  </Tooltip>
                )
              : undefined
          }
          onChange={onChange}
        />
      )}
    </FormField>
  )
}
