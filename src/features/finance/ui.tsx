import React, { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { IconButton } from '@/components/ui/icon-button'
import { Label } from '@/components/ui/label'
import { EmptyState as SharedEmptyState } from '@/components/molecules/empty-state'
import { CalcExplainer } from './CalcExplainer'
import type { Explanation } from './calculationGuide'

export const thCls =
  'bg-background border-b border-border text-left px-4 py-3 text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground whitespace-nowrap'
export const tdCls = 'px-4 py-3 text-sm text-foreground align-middle'
export const inputCls =
  'w-full h-10 max-md:h-12 px-3 text-md border border-border rounded-lg max-md:rounded-xl bg-white text-foreground placeholder:text-placeholder focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring'

export function AmountRow({
  label,
  value,
  strong,
  negative,
  explain,
}: {
  label: string
  value: string
  strong?: boolean
  negative?: boolean
  /** Adds the "¿Cómo se calcula?" dropdown under the row. */
  explain?: Explanation | null
}) {
  return (
    <div className={cn(strong && 'bg-background')}>
      <div className="flex items-center justify-between gap-3 px-5 py-3">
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
      {explain && <CalcExplainer items={[explain]} className="px-5 pb-3 -mt-2" />}
    </div>
  )
}

/**
 * A line the backend returns but does not compute yet: it always arrives as 0,
 * so rendering the amount would read as a real $0. The label stays, so the
 * structure of the statement is visible, and the value says why it is empty.
 */
export function NotComputedRow({
  label,
  explain,
}: {
  label: string
  explain?: Explanation | null
}) {
  return (
    <div>
      <div className="flex items-center justify-between px-5 py-3">
        <span className="text-sm text-muted-foreground">{label}</span>
        <span title="Todavía no se calcula: no se suma en los totales.">
          <Badge dot={false}>En desarrollo</Badge>
        </span>
      </div>
      {explain && <CalcExplainer items={[explain]} className="px-5 pb-3 -mt-2" />}
    </div>
  )
}

/** Short explanatory note inside a card, above its rows or table. */
export function CardNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 border-b border-border bg-primary-50 px-5 py-2.5 text-xs text-primary">
      <Icon name="info" size={14} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  )
}

export function EmptyState({ icon, message }: { icon: string; message: string }) {
  return (
    <SharedEmptyState
      icon={
        <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Icon name={icon} size={18} />
        </span>
      }
      className="text-center"
    >
      {message}
    </SharedEmptyState>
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
          'appearance-none w-full h-10 max-md:h-12 pl-3 pr-8 border border-border rounded-lg max-md:rounded-xl text-md text-foreground bg-white cursor-pointer',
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-primary-900/40 backdrop-blur-[2px] md:p-6"
      onClick={onClose}
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          onSubmit()
        }}
        className="bg-card shadow-xl w-full h-full md:h-auto md:max-w-2xl md:max-h-[calc(100vh-3rem)] md:rounded-2xl flex flex-col overflow-hidden animate-tc-fade-up"
      >
        <div className="px-6 py-4 border-b border-border shrink-0 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary">
              <Icon name={icon} size={20} />
            </span>
            <h2 className="text-lg font-bold text-foreground tracking-tight truncate">{title}</h2>
          </div>
          <IconButton variant="ghost" aria-label="Cerrar" onClick={onClose}>
            <Icon name="x" size={16} />
          </IconButton>
        </div>

        <div className="overflow-y-auto flex-1 px-6 py-5 flex flex-col gap-4">
          {children}
          {error && <p className="text-sm text-destructive-900">{error}</p>}
        </div>

        <div className="px-6 py-3.5 border-t border-border bg-background shrink-0 flex items-center justify-end gap-2.5 max-md:[&>button]:flex-1">
          <Button variant="secondary" iconLeft={<Icon name="x" size={16} />} onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" loading={saving} iconLeft={<Icon name="check" size={16} />}>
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-primary-900/40 backdrop-blur-[2px]"
      onClick={onCancel}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-card rounded-2xl shadow-xl w-full max-w-[400px] overflow-hidden animate-tc-fade-up"
      >
        <div className="flex items-start gap-3.5 px-6 py-5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-destructive-100 text-destructive-900">
            <Icon name="trash-2" size={20} />
          </span>
          <div>
            <h2 className="text-base font-bold text-foreground">{title}</h2>
            <p className="text-sm text-muted-foreground mt-1.5">{description}</p>
          </div>
        </div>
        <div className="px-6 py-3.5 border-t border-border bg-background flex items-center justify-end gap-2.5 max-md:[&>button]:flex-1">
          <Button variant="secondary" iconLeft={<Icon name="x" size={16} />} onClick={onCancel}>
            Cancelar
          </Button>
          <Button
            variant="danger"
            loading={busy}
            iconLeft={<Icon name="trash-2" size={16} />}
            onClick={onConfirm}
          >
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
        <IconButton variant="ghost" size="sm" aria-label="Editar" onClick={onEdit}>
          <Icon name="pencil" size={14} />
        </IconButton>
      )}
      {onDelete && (
        <IconButton
          variant="ghost"
          size="sm"
          aria-label="Eliminar"
          className="enabled:hover:bg-destructive-100 enabled:hover:text-destructive-900"
          onClick={onDelete}
        >
          <Icon name="trash-2" size={14} />
        </IconButton>
      )}
    </div>
  )
}
