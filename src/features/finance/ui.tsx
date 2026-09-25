import React, { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'

export const thCls =
  'bg-muted border-b border-border text-left px-4 py-3 text-xs font-semibold text-muted-foreground whitespace-nowrap'
export const tdCls = 'px-4 py-3 text-sm text-foreground align-middle'
export const inputCls =
  'w-full h-9 px-3 text-sm border border-border rounded-lg bg-white text-foreground focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring'

export function SectionCard({
  title,
  subtitle,
  action,
  children,
}: {
  title: string
  subtitle?: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-border flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          {subtitle && <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </div>
  )
}

export function AmountRow({
  label,
  value,
  strong,
  negative,
}: {
  label: string
  value: string
  strong?: boolean
  negative?: boolean
}) {
  return (
    <div className={cn('flex items-center justify-between px-5 py-3', strong && 'bg-muted')}>
      <span
        className={cn('text-sm', strong ? 'font-bold text-foreground' : 'text-muted-foreground')}
      >
        {label}
      </span>
      <span
        className={cn(
          'text-sm tabular-nums',
          strong ? 'font-bold' : 'font-semibold',
          negative ? 'text-destructive-900' : 'text-foreground',
        )}
      >
        {value}
      </span>
    </div>
  )
}

/**
 * A line the backend returns but does not compute yet: it always arrives as 0,
 * so rendering the amount would read as a real $0. The label stays, so the
 * structure of the statement is visible, and the value says why it is empty.
 */
export function NotComputedRow({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-between px-5 py-3">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span
        className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground"
        title="Todavía no se calcula: no se suma en los totales."
      >
        En desarrollo
      </span>
    </div>
  )
}

/** Short explanatory note inside a card, above its rows or table. */
export function CardNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 border-b border-border bg-muted px-5 py-2.5 text-xs text-muted-foreground">
      <Icon name="info" size={14} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  )
}

export function EmptyState({ icon, message }: { icon: string; message: string }) {
  return (
    <div className="flex flex-col items-center gap-2 px-5 py-10 text-center">
      <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center">
        <Icon name={icon} size={18} className="text-muted-foreground" />
      </div>
      <p className="text-sm text-muted-foreground">{message}</p>
    </div>
  )
}

export function StateMessage({
  children,
  tone = 'muted',
}: {
  children: React.ReactNode
  tone?: 'muted' | 'error'
}) {
  return (
    <p
      className={cn(
        'px-5 py-8 text-sm text-center',
        tone === 'error' ? 'text-destructive-900' : 'text-muted-foreground',
      )}
    >
      {children}
    </p>
  )
}

export function SelectNative({
  id,
  value,
  onChange,
  options,
  disabled,
}: {
  id?: string
  value: string
  onChange: (v: string) => void
  options: Array<{ label: string; value: string }>
  disabled?: boolean
}) {
  return (
    <div className="relative">
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          'appearance-none w-full h-9 pl-3 pr-8 border border-border rounded-lg text-sm text-foreground bg-white cursor-pointer',
          'focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring',
          'disabled:bg-muted disabled:cursor-not-allowed',
        )}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
        <Icon name="chevron-down" size={14} />
      </span>
    </div>
  )
}

export function Field({
  id,
  label,
  required,
  optional,
  children,
}: {
  id: string
  label: string
  required?: boolean
  optional?: boolean
  children: React.ReactNode
}) {
  return (
    <div>
      <Label htmlFor={id} required={required} optional={optional}>
        {label}
      </Label>
      {children}
    </div>
  )
}

export function ModalShell({
  title,
  icon,
  onClose,
  onSubmit,
  submitLabel,
  saving,
  error,
  children,
}: {
  title: string
  icon: string
  onClose: () => void
  onSubmit: () => void
  submitLabel: string
  saving?: boolean
  error?: string | null
  children: React.ReactNode
}) {
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onEsc)
    return () => document.removeEventListener('keydown', onEsc)
  }, [onClose])

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-primary-900/40"
      onClick={onClose}
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          onSubmit()
        }}
        className="bg-card rounded-xl shadow-xl w-full max-w-2xl max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden animate-tc-fade-up"
      >
        <div className="px-6 py-4 border-b border-border shrink-0 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
              <Icon name={icon} size={20} className="text-primary" />
            </div>
            <h2 className="text-lg font-bold text-foreground tracking-tight truncate">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-8 h-8 rounded-md flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-[120ms] cursor-pointer shrink-0"
          >
            <Icon name="x" size={16} />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 px-6 py-4 flex flex-col gap-4">
          {children}
          {error && <p className="text-sm text-destructive-900">{error}</p>}
        </div>

        <div className="px-6 py-3.5 border-t border-border bg-muted shrink-0 flex items-center justify-end gap-2.5">
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" loading={saving}>
            {submitLabel}
          </Button>
        </div>
      </form>
    </div>,
    document.body,
  )
}

export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  onCancel,
  onConfirm,
  busy,
}: {
  title: string
  description: string
  confirmLabel: string
  onCancel: () => void
  onConfirm: () => void
  busy?: boolean
}) {
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-primary-900/40"
      onClick={onCancel}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-card rounded-xl shadow-xl w-full max-w-md overflow-hidden animate-tc-fade-up"
      >
        <div className="px-6 py-5">
          <h2 className="text-base font-bold text-foreground">{title}</h2>
          <p className="text-sm text-muted-foreground mt-1.5">{description}</p>
        </div>
        <div className="px-6 py-3.5 border-t border-border bg-muted flex items-center justify-end gap-2.5">
          <Button variant="secondary" onClick={onCancel}>
            Cancelar
          </Button>
          <Button variant="danger" loading={busy} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

export function RowActions({ onEdit, onDelete }: { onEdit?: () => void; onDelete?: () => void }) {
  if (!onEdit && !onDelete) return null
  return (
    <div className="flex items-center justify-end gap-1">
      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          aria-label="Editar"
          className="w-8 h-8 rounded-md flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-[120ms] cursor-pointer"
        >
          <Icon name="pencil" size={14} />
        </button>
      )}
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          aria-label="Eliminar"
          className="w-8 h-8 rounded-md flex items-center justify-center text-muted-foreground hover:bg-destructive-100 hover:text-destructive-900 transition-colors duration-[120ms] cursor-pointer"
        >
          <Icon name="trash-2" size={14} />
        </button>
      )}
    </div>
  )
}
