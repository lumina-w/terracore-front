/**
 * MovimientosTable — tbody rows + mobile cards for the stock-movements list.
 *
 * Action column rules:
 *   Invertir  — always active for admin
 *             — active for operator only within the first 10 min AND if they created the movement
 *             — disabled (grayed, tooltip) for operator after 10 min or if not their movement
 *   Borrar    — always active for admin
 *             — active for operator only within the first 10 min AND if they created the movement
 *             — disabled (grayed, tooltip) for operator after 10 min or if not their movement
 */
import type { ReactNode } from 'react'
import { fmtQty } from '@/lib/quantity'
import { Icon } from '@/components/ui/icon'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { IconButton } from '@/components/ui/icon-button'
import type { GlobalMovement } from '@/features/insumos/insumosService'
import { STOCK_REASON_LABELS } from '@/features/insumos/insumosService'

const EDIT_WINDOW_MS = 10 * 60 * 1000 // 10 minutes

function TooltipWrap({ tip, children }: { tip: string; children: ReactNode }) {
  return (
    <span className="relative group/tip inline-flex">
      {children}
      <span className="pointer-events-none absolute bottom-full right-0 mb-1.5 whitespace-nowrap rounded bg-foreground px-2 py-1 text-2xs leading-tight text-background opacity-0 group-hover/tip:opacity-100 transition-opacity duration-150 z-50">
        {tip}
      </span>
    </span>
  )
}

function isInEditWindow(m: GlobalMovement): boolean {
  return Date.now() - new Date(m.createdAt).getTime() < EDIT_WINDOW_MS
}

function normalize(s: string) {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
}

function isOwnMovement(
  m: GlobalMovement,
  currentUserId: string | null,
  currentUserName: string | null,
  currentUserEmail: string | null,
): boolean {
  if (currentUserId && m.userId) {
    return String(m.userId) === String(currentUserId)
  }
  if (currentUserEmail && m.userEmail) {
    return m.userEmail === currentUserEmail
  }
  if (!currentUserName) return false
  const cur = normalize(currentUserName)
  const candidates = [m.userName, m.userFullName].filter(Boolean) as string[]
  return candidates.some((c) => {
    const n = normalize(c)
    return n === cur || n.split(/\s+/)[0] === cur || n.includes(cur) || cur.includes(n)
  })
}

// ── desktop td helpers ────────────────────────────────────────────────────────

function TipoBadge({ tipo }: { tipo: 'entrada' | 'salida' }) {
  return (
    <Badge tone={tipo === 'entrada' ? 'success' : 'error'} dot={false} className="gap-1">
      <Icon name={tipo === 'entrada' ? 'plus' : 'minus'} size={10} />
      {tipo === 'entrada' ? 'Entrada' : 'Salida'}
    </Badge>
  )
}

// ── action buttons ────────────────────────────────────────────────────────────

interface ActionBtnsProps {
  m: GlobalMovement
  isAdmin: boolean
  currentUserId: string | null
  currentUserName: string | null
  currentUserEmail: string | null
  deletingId: string | null
  onInvert: (m: GlobalMovement) => void
  onDelete: (m: GlobalMovement) => void
  size?: 'sm' | 'lg'
}

function getDisabledTip(
  m: GlobalMovement,
  currentUserId: string | null,
  currentUserName: string | null,
  currentUserEmail: string | null,
): string {
  if (!isOwnMovement(m, currentUserId, currentUserName, currentUserEmail))
    return 'Solo el creador puede modificar este movimiento'
  return 'Ventana de edición cerrada'
}

function ActionBtns({
  m,
  isAdmin,
  currentUserId,
  currentUserName,
  currentUserEmail,
  deletingId,
  onInvert,
  onDelete,
  size = 'lg',
}: ActionBtnsProps) {
  const own = isOwnMovement(m, currentUserId, currentUserName, currentUserEmail)
  const inWindow = isInEditWindow(m)
  const canInvert = isAdmin || (own && inWindow)
  const canDelete = isAdmin || (own && inWindow)
  const isDeleting = deletingId === m.id
  const iconSize = size === 'sm' ? 12 : 14
  const disabledTip = getDisabledTip(m, currentUserId, currentUserName, currentUserEmail)
  const disabledCls =
    'inline-flex size-8 items-center justify-center text-muted-foreground/25 cursor-not-allowed'

  return (
    <>
      {/* ── Invertir — conditional ──────────────────────────────────── */}
      {canInvert ? (
        <IconButton
          variant="ghost"
          size="sm"
          title="Crear movimiento opuesto"
          aria-label="Invertir movimiento"
          onClick={() => onInvert(m)}
        >
          <Icon name="arrow-left-right" size={iconSize} />
        </IconButton>
      ) : (
        <TooltipWrap tip={disabledTip}>
          <span className={disabledCls}>
            <Icon name="arrow-left-right" size={iconSize} />
          </span>
        </TooltipWrap>
      )}

      {/* ── Borrar — conditional ────────────────────────────────────── */}
      {canDelete ? (
        <IconButton
          variant="ghost"
          size="sm"
          title="Eliminar movimiento"
          aria-label="Eliminar movimiento"
          disabled={isDeleting}
          onClick={() => onDelete(m)}
          className="text-destructive enabled:hover:bg-destructive-100 enabled:hover:text-destructive-900"
        >
          {isDeleting ? (
            <Icon name="loader-circle" size={iconSize} className="animate-spin" />
          ) : (
            <Icon name="trash-2" size={iconSize} />
          )}
        </IconButton>
      ) : (
        <TooltipWrap tip={disabledTip}>
          <span className={disabledCls}>
            <Icon name="trash-2" size={iconSize} />
          </span>
        </TooltipWrap>
      )}
    </>
  )
}

// ── main component ────────────────────────────────────────────────────────────

export interface MovimientosTableProps {
  /** Paginated rows to render */
  paginated: GlobalMovement[]
  /** Total after filtering (used to show empty-state message) */
  filteredCount: number
  isAdmin: boolean
  currentUserId: string | null
  currentUserName: string | null
  currentUserEmail: string | null
  deletingId: string | null
  fmtDateTime: (iso: string) => string
  onInvert: (m: GlobalMovement) => void
  onDelete: (m: GlobalMovement) => void
}

export function MovimientosTable({
  paginated,
  filteredCount,
  isAdmin,
  currentUserId,
  currentUserName,
  currentUserEmail,
  deletingId,
  fmtDateTime,
  onInvert,
  onDelete,
}: MovimientosTableProps) {
  const emptyRow = (
    <tr>
      <td colSpan={10} className="px-4 py-8 text-center text-sm text-muted-foreground italic">
        Sin resultados para los filtros aplicados.
      </td>
    </tr>
  )

  return (
    <>
      {/* ── DESKTOP tbody ── */}
      <tbody>
        {filteredCount === 0
          ? emptyRow
          : paginated.map((m) => (
              <tr key={m.id} className="border-b border-muted last:border-0 hover:bg-background">
                {/* Insumo */}
                <td className="px-4 py-3">
                  <span className="font-medium text-foreground">{m.supplyName}</span>
                  <span className="ml-1.5 font-mono text-xs text-muted-foreground">
                    {m.supplyCode}
                  </span>
                </td>
                {/* Tipo */}
                <td className="px-4 py-3">
                  <TipoBadge tipo={m.tipo} />
                </td>
                {/* Cantidad */}
                <td className="px-4 py-3 text-right font-semibold tabular-nums">
                  {fmtQty(m.cantidad)}
                </td>
                {/* Anterior */}
                <td className="px-4 py-3 text-right text-muted-foreground tabular-nums">
                  {fmtQty(m.cantidadAnterior)}
                </td>
                {/* Nuevo */}
                <td className="px-4 py-3 text-right text-muted-foreground tabular-nums">
                  {fmtQty(m.cantidadNueva)}
                </td>
                {/* Motivo */}
                <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                  {(m.reason && STOCK_REASON_LABELS[m.reason.trim()]) || '—'}
                </td>
                {/* Usuario */}
                <td className="px-4 py-3 text-muted-foreground">
                  {m.userFullName ?? m.userName ?? '—'}
                </td>
                {/* Fecha */}
                <td className="px-4 py-3 whitespace-nowrap text-muted-foreground text-xs">
                  {fmtDateTime(m.createdAt)}
                </td>
                {/* Nota */}
                <td
                  className="px-4 py-3 text-muted-foreground max-w-[160px] truncate"
                  title={m.nota ?? undefined}
                >
                  {m.nota && !STOCK_REASON_LABELS[m.nota.trim()] ? m.nota : '—'}
                </td>
                {/* Acciones */}
                <td className="px-4 py-3 text-center whitespace-nowrap">
                  <ActionBtns
                    m={m}
                    isAdmin={isAdmin}
                    currentUserId={currentUserId}
                    currentUserName={currentUserName}
                    currentUserEmail={currentUserEmail}
                    deletingId={deletingId}
                    onInvert={onInvert}
                    onDelete={onDelete}
                  />
                </td>
              </tr>
            ))}
      </tbody>

      {/* ── MOBILE cards (rendered outside tbody via React.Fragment trick in caller) ── */}
      {/* Note: caller wraps desktop in <table>, mobile is rendered separately.       */}
      {/* This export also provides a MobileCards sub-component for the mobile view.   */}
    </>
  )
}

// ── MobileCards — separate export for mobile rendering ───────────────────────

export function MovimientosMobileCards({
  paginated,
  filteredCount,
  isAdmin,
  currentUserId,
  currentUserName,
  currentUserEmail,
  deletingId,
  fmtDateTime,
  onInvert,
  onDelete,
}: MovimientosTableProps) {
  if (filteredCount === 0) {
    return (
      <p className="text-sm text-muted-foreground italic text-center py-4">
        Sin resultados para los filtros aplicados.
      </p>
    )
  }

  return (
    <>
      {paginated.map((m) => (
        <div
          key={m.id}
          className="flex flex-col gap-1.5 rounded-xl border border-border bg-white p-3.5"
        >
          {/* Header row */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Badge
                tone={m.tipo === 'entrada' ? 'success' : 'error'}
                dot={false}
                className="shrink-0"
              >
                {m.tipo === 'entrada' ? '+' : '−'}
                {fmtQty(m.cantidad)}
              </Badge>
              <span className="truncate text-md font-semibold text-foreground">{m.supplyName}</span>
            </div>
            <span className="text-xs text-muted-foreground shrink-0">
              {fmtDateTime(m.createdAt)}
            </span>
          </div>

          {/* Meta row */}
          <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
            <span className="font-mono text-muted-foreground/70">{m.supplyCode}</span>
            <span>
              {fmtQty(m.cantidadAnterior)} → {fmtQty(m.cantidadNueva)}
            </span>
            {(m.userFullName ?? m.userName) && <span>· {m.userFullName ?? m.userName}</span>}
            {m.reason && STOCK_REASON_LABELS[m.reason.trim()] && (
              <span>· {STOCK_REASON_LABELS[m.reason.trim()]}</span>
            )}
          </div>

          {/* Nota */}
          {m.nota && !STOCK_REASON_LABELS[m.nota.trim()] && (
            <p className="text-xs text-foreground/80">{m.nota}</p>
          )}

          {/* Action buttons */}
          <div className="flex gap-1.5 mt-1.5 border-t border-muted pt-2.5">
            {/* Invertir — conditional */}
            {isAdmin ||
            (isOwnMovement(m, currentUserId, currentUserName, currentUserEmail) &&
              isInEditWindow(m)) ? (
              <Button
                variant="secondary"
                size="sm"
                className="flex-1 max-md:min-h-10"
                iconLeft={<Icon name="arrow-left-right" size={12} />}
                onClick={() => onInvert(m)}
              >
                Invertir
              </Button>
            ) : (
              <TooltipWrap
                tip={getDisabledTip(m, currentUserId, currentUserName, currentUserEmail)}
              >
                <span className="flex h-8 flex-1 select-none items-center justify-center gap-2 rounded-md bg-muted/50 text-sm font-semibold text-muted-foreground/30 cursor-not-allowed">
                  <Icon name="arrow-left-right" size={12} /> Invertir
                </span>
              </TooltipWrap>
            )}

            {/* Borrar — conditional */}
            {isAdmin ||
            (isOwnMovement(m, currentUserId, currentUserName, currentUserEmail) &&
              isInEditWindow(m)) ? (
              <Button
                variant="danger"
                size="sm"
                className="max-md:min-h-10"
                disabled={deletingId === m.id}
                onClick={() => onDelete(m)}
                title="Eliminar movimiento"
                iconLeft={
                  deletingId === m.id ? (
                    <Icon name="loader-circle" size={12} className="animate-spin" />
                  ) : (
                    <Icon name="trash-2" size={12} />
                  )
                }
              >
                Eliminar
              </Button>
            ) : (
              <TooltipWrap
                tip={getDisabledTip(m, currentUserId, currentUserName, currentUserEmail)}
              >
                <span className="flex h-8 select-none items-center justify-center gap-2 rounded-md bg-muted/50 px-3 text-sm font-semibold text-muted-foreground/30 cursor-not-allowed">
                  <Icon name="trash-2" size={12} />
                  Eliminar
                </span>
              </TooltipWrap>
            )}
          </div>
        </div>
      ))}
    </>
  )
}
