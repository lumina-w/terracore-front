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
import { Icon } from '@/components/ui/icon'
import { cn } from '@/lib/utils'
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
    <span
      className={cn(
        'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium',
        tipo === 'entrada'
          ? 'bg-success-100 text-success-700'
          : 'bg-destructive-100 text-destructive-700',
      )}
    >
      {tipo === 'entrada' ? <Icon name="plus" size={10} /> : <Icon name="minus" size={10} />}
      {tipo === 'entrada' ? 'Entrada' : 'Salida'}
    </span>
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
  const btnSize = size === 'sm' ? 'w-[26px] h-[26px]' : 'w-[30px] h-[30px]'
  const iconSize = size === 'sm' ? 12 : 14
  const disabledTip = getDisabledTip(m, currentUserId, currentUserName, currentUserEmail)

  return (
    <>
      {/* ── Invertir — conditional ──────────────────────────────────── */}
      {canInvert ? (
        <button
          title="Crear movimiento opuesto"
          onClick={() => onInvert(m)}
          className={cn(
            btnSize,
            'rounded-md inline-flex items-center justify-center',
            'text-muted-foreground hover:bg-muted hover:text-foreground',
            'transition-colors duration-[120ms] cursor-pointer',
          )}
        >
          <Icon name="arrow-left-right" size={iconSize} />
        </button>
      ) : (
        <TooltipWrap tip={disabledTip}>
          <span
            className={cn(
              btnSize,
              'inline-flex items-center justify-center',
              'text-muted-foreground/25 cursor-not-allowed',
            )}
          >
            <Icon name="arrow-left-right" size={iconSize} />
          </span>
        </TooltipWrap>
      )}

      {/* ── Borrar — conditional ────────────────────────────────────── */}
      {canDelete ? (
        <button
          title="Eliminar movimiento"
          disabled={isDeleting}
          onClick={() => onDelete(m)}
          className={cn(
            btnSize,
            'rounded-md inline-flex items-center justify-center',
            'text-destructive hover:bg-destructive-100 hover:text-destructive-900',
            'transition-colors duration-[120ms] cursor-pointer disabled:opacity-40',
          )}
        >
          {isDeleting ? (
            <Icon name="loader-circle" size={iconSize} className="animate-spin" />
          ) : (
            <Icon name="trash-2" size={iconSize} />
          )}
        </button>
      ) : (
        <TooltipWrap tip={disabledTip}>
          <span
            className={cn(
              btnSize,
              'inline-flex items-center justify-center',
              'text-muted-foreground/25 cursor-not-allowed',
            )}
          >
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
              <tr key={m.id} className="border-b border-border/50 hover:bg-muted/40">
                {/* Insumo */}
                <td className="px-4 py-2.5">
                  <span className="font-medium text-foreground">{m.supplyName}</span>
                  <span className="ml-1.5 text-xs text-muted-foreground font-mono">
                    {m.supplyCode}
                  </span>
                </td>
                {/* Tipo */}
                <td className="px-4 py-2.5">
                  <TipoBadge tipo={m.tipo} />
                </td>
                {/* Cantidad */}
                <td className="px-4 py-2.5 text-right font-medium tabular-nums">{m.cantidad}</td>
                {/* Anterior */}
                <td className="px-4 py-2.5 text-right text-muted-foreground tabular-nums">
                  {m.cantidadAnterior}
                </td>
                {/* Nuevo */}
                <td className="px-4 py-2.5 text-right text-muted-foreground tabular-nums">
                  {m.cantidadNueva}
                </td>
                {/* Motivo */}
                <td className="px-4 py-2.5 text-muted-foreground whitespace-nowrap">
                  {(m.reason && STOCK_REASON_LABELS[m.reason.trim()]) || '—'}
                </td>
                {/* Usuario */}
                <td className="px-4 py-2.5 text-muted-foreground">
                  {m.userFullName ?? m.userName ?? '—'}
                </td>
                {/* Fecha */}
                <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground text-xs">
                  {fmtDateTime(m.createdAt)}
                </td>
                {/* Nota */}
                <td
                  className="px-4 py-2.5 text-muted-foreground max-w-[160px] truncate"
                  title={m.nota ?? undefined}
                >
                  {m.nota && !STOCK_REASON_LABELS[m.nota.trim()] ? m.nota : '—'}
                </td>
                {/* Acciones */}
                <td className="px-4 py-2.5 text-center whitespace-nowrap">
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
        <div key={m.id} className="border border-border rounded-lg p-3 flex flex-col gap-1.5">
          {/* Header row */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={cn(
                  'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium shrink-0',
                  m.tipo === 'entrada'
                    ? 'bg-success-100 text-success-700'
                    : 'bg-destructive-100 text-destructive-700',
                )}
              >
                {m.tipo === 'entrada' ? '+' : '−'}
                {m.cantidad}
              </span>
              <span className="text-sm font-medium text-foreground truncate">{m.supplyName}</span>
            </div>
            <span className="text-xs text-muted-foreground shrink-0">
              {fmtDateTime(m.createdAt)}
            </span>
          </div>

          {/* Meta row */}
          <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
            <span className="font-mono text-muted-foreground/70">{m.supplyCode}</span>
            <span>
              {m.cantidadAnterior} → {m.cantidadNueva}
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
          <div className="flex gap-1.5 mt-1.5 pt-1.5 border-t border-border">
            {/* Invertir — conditional */}
            {isAdmin ||
            (isOwnMovement(m, currentUserId, currentUserName, currentUserEmail) &&
              isInEditWindow(m)) ? (
              <button
                onClick={() => onInvert(m)}
                className="flex-1 flex items-center justify-center gap-1 py-1 text-xs font-medium text-muted-foreground bg-muted rounded hover:bg-border transition-colors cursor-pointer"
              >
                <Icon name="arrow-left-right" size={12} /> Invertir
              </button>
            ) : (
              <TooltipWrap
                tip={getDisabledTip(m, currentUserId, currentUserName, currentUserEmail)}
              >
                <span className="flex-1 flex items-center justify-center gap-1 py-1 text-xs font-medium text-muted-foreground/30 bg-muted/50 rounded cursor-not-allowed select-none">
                  <Icon name="arrow-left-right" size={12} /> Invertir
                </span>
              </TooltipWrap>
            )}

            {/* Borrar — conditional */}
            {isAdmin ||
            (isOwnMovement(m, currentUserId, currentUserName, currentUserEmail) &&
              isInEditWindow(m)) ? (
              <button
                disabled={deletingId === m.id}
                onClick={() => onDelete(m)}
                className="flex items-center justify-center gap-1 px-2.5 py-1 text-xs font-medium text-destructive bg-destructive-100 rounded hover:bg-destructive-200 transition-colors cursor-pointer disabled:opacity-40"
                title="Eliminar movimiento"
              >
                {deletingId === m.id ? (
                  <Icon name="loader-circle" size={12} className="animate-spin" />
                ) : (
                  <Icon name="trash-2" size={12} />
                )}
                Eliminar
              </button>
            ) : (
              <TooltipWrap
                tip={getDisabledTip(m, currentUserId, currentUserName, currentUserEmail)}
              >
                <span className="flex items-center justify-center gap-1 px-2.5 py-1 text-xs font-medium text-muted-foreground/30 bg-muted/50 rounded cursor-not-allowed select-none">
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
