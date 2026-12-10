import React from 'react'
import { Icon } from '@/components/ui/icon'
import { Tooltip } from '@/components/ui/info-tip'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { CustomSelect } from '@/components/shared/form-fields'
import { type FacilityOption, type facilityFieldState } from '@/lib/facilityField'
import { FormGrid } from '@/components/molecules/form-grid'
import {
  controlledFieldIsFilled,
  useReportRequiredField,
  withInvalidControl,
} from '@/components/molecules/form-validity'
import { ModalShell } from '@/components/molecules/modal-shell'
import { useActiveFacility } from '@/context/facility-context'

/**
 * The create and edit modal of every module: `ModalShell` (full screen on a
 * phone), the fields laid out by `FormGrid` (two columns, a lone last field takes
 * the row) and the legend under them. Each module only passes its fields.
 */
export function FormModal({
  icon,
  title,
  subtitle,
  onClose,
  footer,
  legend = true,
  children,
}: {
  icon: string
  title: React.ReactNode
  subtitle?: React.ReactNode
  onClose: () => void
  footer: React.ReactNode
  legend?: boolean
  children: React.ReactNode
}) {
  return (
    <ModalShell
      icon={icon}
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      fullScreen
      footer={footer}
    >
      <FormGrid>{children}</FormGrid>
      {legend && <FormLegend />}
    </ModalShell>
  )
}

const DEFAULT_ID_DISABLED_TIP =
  'Se calcula automáticamente con el prefijo del tipo o módulo y el siguiente consecutivo disponible.'

/** Label (with the required mark) over its control, plus an optional hint, error or disabled tooltip. */
export function FormField({
  id,
  label,
  required = false,
  optional,
  hint,
  error,
  disabledTip,
  children,
}: {
  id: string
  label: string
  required?: boolean
  optional?: boolean
  hint?: React.ReactNode
  error?: React.ReactNode
  disabledTip?: React.ReactNode
  children: React.ReactNode
}) {
  const isId = label === 'ID'
  const effectiveRequired = isId ? true : required
  const effectiveOptional = isId ? false : (optional ?? !required)
  const effectiveTip = disabledTip ?? (isId ? DEFAULT_ID_DISABLED_TIP : undefined)
  const filled = controlledFieldIsFilled(children)
  useReportRequiredField(id, effectiveRequired, filled)
  const missingRequired = effectiveRequired && filled === false
  const rendered = withInvalidControl(children, Boolean(error) || missingRequired)
  const control = effectiveTip ? (
    <Tooltip tip={effectiveTip} hoverOnly className="block w-full">
      <div className="w-full">{rendered}</div>
    </Tooltip>
  ) : (
    rendered
  )
  return (
    <div className="flex flex-col gap-1.5">
      <Label
        htmlFor={id}
        required={effectiveRequired}
        optional={effectiveOptional}
        className="mb-0 max-md:text-sm"
      >
        {label}
      </Label>
      {control}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      {error && <span className="text-xs text-destructive">{error}</span>}
    </div>
  )
}

/** Read-only ID field shared by FormModal forms: always required, monospace, `#` icon and auto-code tooltip. */
export function IdField({
  id,
  value,
  placeholder = 'Se asigna al guardar',
  hint,
  disabledTip,
  className,
}: {
  id: string
  value: string
  placeholder?: string
  hint?: React.ReactNode
  disabledTip?: React.ReactNode
  className?: string
}) {
  return (
    <FormField id={id} label="ID" required hint={hint} disabledTip={disabledTip}>
      <Input
        id={id}
        className={cn('font-mono', className)}
        iconLeft={<Icon name="hash" size={16} />}
        placeholder={placeholder}
        value={value}
        readOnly
      />
    </FormField>
  )
}

export const TEXTAREA_CLS =
  'w-full h-auto max-md:h-auto min-h-10 max-md:min-h-12 px-3 py-2 max-md:py-3 border border-border rounded-lg text-md text-foreground bg-white placeholder:text-placeholder transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring resize-none overflow-hidden field-sizing-content max-md:rounded-xl max-md:text-base'

function syncTextareaHeight(el: HTMLTextAreaElement | null) {
  if (!el) return
  if (!el.value) {
    el.style.height = ''
    return
  }
  el.style.height = 'auto'
  el.style.height = el.scrollHeight > 0 ? `${el.scrollHeight}px` : ''
}

/** Shared notes control: matches standard input height when empty and grows vertically as text wraps. */
export const NotesInput = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(function NotesInput({ className, rows: _rows, onInput, ...props }, ref) {
  const innerRef = React.useRef<HTMLTextAreaElement | null>(null)

  const setRefs = React.useCallback(
    (node: HTMLTextAreaElement | null) => {
      innerRef.current = node
      if (typeof ref === 'function') ref(node)
      else if (ref) ref.current = node
    },
    [ref],
  )

  React.useLayoutEffect(() => {
    syncTextareaHeight(innerRef.current)
  }, [props.value, props.defaultValue])

  React.useEffect(() => {
    const el = innerRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    let lastWidth = el.clientWidth
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === lastWidth) return
      lastWidth = el.clientWidth
      syncTextareaHeight(el)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return (
    <textarea
      {...props}
      ref={setRefs}
      rows={1}
      onInput={(e) => {
        syncTextareaHeight(e.currentTarget)
        onInput?.(e)
      }}
      className={cn(className, TEXTAREA_CLS)}
    />
  )
})

/** The optional Notas of a form: a textarea that grows with its text, and its counter. */
export function NotesField({
  id,
  value,
  onChange,
  placeholder,
  maxLength = 500,
}: {
  id: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  maxLength?: number
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} optional className="mb-0 max-md:text-sm">
        Notas
      </Label>
      <NotesInput
        id={id}
        className={TEXTAREA_CLS}
        rows={1}
        maxLength={maxLength}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <span className="text-xs text-muted-foreground text-right">
        {value.length}/{maxLength}
      </span>
    </div>
  )
}

export function FormLegend() {
  return (
    <div className="mt-4 flex flex-col gap-1 text-xs text-muted-foreground">
      <span className="flex items-center gap-1">
        <span className="font-semibold text-destructive">*</span> Los campos marcados con asterisco
        son obligatorios.
      </span>
      <span className="flex items-center gap-1.5">
        <Icon name="cloud" size={14} />
        Se guarda aunque no tengas conexión.
      </span>
    </div>
  )
}

const NO_FACILITY = 'Sin sede'

/**
 * The Sede of a form. Render it only when `state.shown`, so `FormGrid` counts
 * it only when it is on screen. "Sin sede" is offered only to a record that
 * had none (the server refuses going back to none).
 */
export function FacilityField({
  id,
  facilities,
  state,
  hadFacility,
  value,
  onChange,
}: {
  id: string
  facilities: FacilityOption[]
  state: ReturnType<typeof facilityFieldState>
  hadFacility: boolean
  value: string
  onChange: (facilityId: string) => void
}) {
  if (state.locked && state.only)
    return (
      <FormField
        id={id}
        label="Sede"
        required
        disabledTip="Se usa la sede activa (solo hay una sede activa disponible)."
      >
        <Input id={id} value={state.only.name} disabled readOnly />
      </FormField>
    )
  const idToName = new Map(facilities.map((f) => [f.id, f.name]))
  const nameToId = new Map(facilities.map((f) => [f.name, f.id]))
  const options = [...(hadFacility ? [] : [NO_FACILITY]), ...facilities.map((f) => f.name)]
  return (
    <FormField id={id} label="Sede" required>
      <CustomSelect
        id={id}
        value={value ? (idToName.get(value) ?? NO_FACILITY) : NO_FACILITY}
        options={options}
        onChange={(v) => onChange(v === NO_FACILITY ? '' : (nameToId.get(v) ?? ''))}
      />
    </FormField>
  )
}

/**
 * The Sede of a form, always on screen: the editable `FacilityField` when the
 * record's facility can be picked, otherwise a read-only box with the facility
 * the new record goes to (the one picked in the header), so every column of the
 * module shows in the form even when it cannot be changed.
 *
 * On a create with several facilities the draft starts without one, so the header's
 * facility is copied into it: fields that depend on it (Ubicación lists the places
 * of that facility) work before saving. With the header on "all" there is none to
 * copy, so the new record's facility is picked here.
 */
export function FormFacility({
  id,
  facilities,
  state,
  hadFacility,
  value,
  onChange,
}: {
  id: string
  facilities: FacilityOption[]
  state: ReturnType<typeof facilityFieldState>
  hadFacility: boolean
  value: string
  onChange: (facilityId: string) => void
}) {
  const { activeFacility } = useActiveFacility()
  const headerId = !state.shown && activeFacility?.is_active !== false ? activeFacility?.id : null
  React.useEffect(() => {
    const defaultId = state.only?.id ?? headerId
    if (defaultId && value !== defaultId) onChange(defaultId)
  }, [state.only?.id, headerId, value, onChange])
  const pickable = facilities.filter((f) => f.is_active !== false)
  if (state.shown)
    return (
      <FacilityField
        id={id}
        facilities={facilities}
        state={state}
        hadFacility={hadFacility}
        value={value}
        onChange={onChange}
      />
    )
  if (!activeFacility && pickable.length > 1)
    return (
      <FormField id={id} label="Sede" required>
        <CustomSelect
          id={id}
          value={value}
          placeholder="Seleccionar sede"
          options={pickable.map((f) => ({ value: f.id, label: f.name }))}
          onChange={onChange}
        />
      </FormField>
    )
  const name =
    facilities.find((f) => f.id === value)?.name ??
    activeFacility?.name ??
    'La sede elegida en el encabezado'
  return (
    <FormField
      id={id}
      label="Sede"
      required
      disabledTip="Se usa la sede activa seleccionada en el encabezado."
    >
      <Input id={id} value={name} disabled readOnly />
    </FormField>
  )
}
