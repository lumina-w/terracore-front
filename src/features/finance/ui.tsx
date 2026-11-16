import React, { useEffect } from 'react'
import { ModalLayer } from '@/components/molecules/modal-layer'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CancelButton, SaveButton } from '@/components/ui/action-buttons'
import { IconButton } from '@/components/ui/icon-button'
import { Label } from '@/components/ui/label'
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
  onDetail,
}: {
  label: string
  value: string
  strong?: boolean
  negative?: boolean
  /** Adds the "¿Cómo se calcula?" dropdown under the row. */
  explain?: Explanation | null
  /** Adds a "Ver detalle" link that lists the records behind the amount. */
  onDetail?: () => void
}) {
  return (
    <div className={cn(strong && 'bg-background')}>
      <div className="grid grid-cols-[1fr_auto_minmax(6rem,auto)] items-center gap-3 px-5 py-3">
        <span
          className={cn(
            'min-w-0 text-sm',
            strong ? 'font-bold text-foreground' : 'text-muted-foreground',
          )}
        >
          {label}
        </span>
        <span className="justify-self-end">
          {onDetail && (
            <Button
              variant="tertiary"
              size="sm"
              iconLeft={<Icon name="eye" size={14} />}
              onClick={onDetail}
              className="h-7 px-2 text-xs"
            >
              Ver detalle
            </Button>
          )}
        </span>
        <span
          className={cn(
            'text-right text-sm tabular-nums',
            strong ? 'font-bold' : 'font-semibold',
            negative ? 'text-destructive-900' : 'text-foreground',
          )}
        >
          {value}
        </span>
      </div>
      {explain && <CalcExplainer items={[explain]} className="px-5 pb-3" />}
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
      {explain && <CalcExplainer items={[explain]} className="px-5 pb-3" />}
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
      <Label htmlFor={id} required={required} optional={optional ?? !required}>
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
  saving,
  error,
  children,
}: {
  title: string
  icon: string
  onClose: () => void
  onSubmit: () => void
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
    <ModalLayer
      className="z-50 bg-primary-900/40 backdrop-blur-[2px] md:p-6"
      onBackdropClick={onClose}
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          onSubmit()
        }}
        className="bg-card shadow-xl w-full h-full md:h-auto md:max-w-2xl md:max-h-[calc(100vh-3rem)] md:rounded-2xl flex flex-col overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-border shrink-0 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary">
              <Icon name={icon} size={20} />
            </span>
            <h2 className="text-lg font-bold text-foreground tracking-tight truncate">{title}</h2>
          </div>
        </div>

        <div className="overflow-y-auto flex-1 px-6 py-5 flex flex-col gap-4">
          {children}
          {error && <p className="text-sm text-destructive-900">{error}</p>}
        </div>

        <div className="px-6 py-3.5 border-t border-border bg-background shrink-0 flex items-center justify-end gap-2.5 max-md:[&>button]:flex-1">
          <CancelButton onClick={onClose} />
          <SaveButton type="submit" loading={saving} />
        </div>
      </form>
    </ModalLayer>,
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
