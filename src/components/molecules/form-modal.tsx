import React from 'react'
import { Icon } from '@/components/ui/icon'
import { Tooltip } from '@/components/ui/info-tip'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { CustomSelect } from '@/components/shared/form-fields'
import { type FacilityOption, type facilityFieldState } from '@/lib/facilityField'
import { FormGrid } from './form-grid'
import { ModalShell } from './modal-shell'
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
  const control = effectiveTip ? (
    <Tooltip tip={effectiveTip} hoverOnly className="block w-full">
      <div className="w-full">{children}</div>
    </Tooltip>
  ) : (
    children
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
  'w-full px-3 py-2.5 border border-border rounded-lg text-md text-foreground bg-white placeholder:text-placeholder transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring resize-none field-sizing-content min-h-10 max-md:rounded-xl max-md:px-3.5 max-md:text-base'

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
      <textarea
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
