import { useEffect, useState } from 'react'
import { X, ExternalLink, Clock, Loader2, Check, XCircle, Trash2 } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { fetchWithAuth } from '@/services/auth'
import { ApiError, throwApiError } from '@/lib/apiError'
import type { AppNotification } from '@/hooks/useNotifications'
import { useRole } from '@/hooks/useRole'
import { approveExport, rejectExport } from '@/services/exportRequest'
import { Button } from '@/components/ui/button'
import { getNotificationTitle } from '@/features/notifications/notificationTypes'

// ── titles / icons / routes ───────────────────────────────────────────────────

const MODULE_ROUTE: Record<string, string> = {
  animal_created: '/animales',
  animal_updated: '/animales',
  animal_deleted: '/animales',
  supply_created: '/insumos',
  supply_updated: '/insumos',
  supply_deleted: '/insumos',
  stock_low: '/insumos',
  tool_created: '/herramientas',
  tool_updated: '/herramientas',
  tool_deleted: '/herramientas',
  batch_created: '/produccion',
  batch_updated: '/produccion',
  batch_deleted: '/produccion',
  vaccine_created: '/salud-animal',
  vaccine_updated: '/salud-animal',
  vaccine_deleted: '/salud-animal',
  csv_import_request: '/actividad',
  csv_import_approved: '/actividad',
  csv_import_rejected: '/actividad',
  export_request_pending: '/actividad',
  export_request_approved: '/actividad',
  export_request_rejected: '/actividad',
}

// ── field schemas (ordered, no nombre/name/id) ────────────────────────────────

type Fmt = 'currency' | 'date' | 'qty' | 'default'
type FieldDef = { key: string; label: string; fmt?: Fmt }

// Fields that should absorb the 'unidad' suffix when it exists in metadata
const QTY_FIELDS = new Set(['cantidad', 'cantidad_minima', 'dosis', 'peso_kg', 'horas_trabajadas'])

// Fields never shown: already in message, meta-only, or handled separately
const ALWAYS_EXCLUDE = new Set([
  'model',
  'id',
  'nombre',
  'name',
  'changes',
  'cambios',
  'unidad',
  'export_id',
])

const MODEL_FIELDS: Record<string, FieldDef[]> = {
  animal: [
    { key: 'codigo', label: 'Código' },
    { key: 'tipo', label: 'Tipo' },
    { key: 'raza', label: 'Raza' },
    { key: 'peso_kg', label: 'Peso', fmt: 'qty' },
    { key: 'estado_salud', label: 'Estado de salud' },
    { key: 'ubicacion', label: 'Ubicación' },
    { key: 'fecha_nacimiento', label: 'Fecha de nacimiento', fmt: 'date' },
    { key: 'precio_compra', label: 'Precio de compra', fmt: 'currency' },
  ],
  supply: [
    { key: 'codigo', label: 'Código' },
    { key: 'categoria', label: 'Categoría' },
    { key: 'cantidad', label: 'Cantidad', fmt: 'qty' },
    { key: 'cantidad_minima', label: 'Stock mínimo', fmt: 'qty' },
    { key: 'proveedor', label: 'Proveedor' },
    { key: 'costo_unitario', label: 'Costo unitario', fmt: 'currency' },
    { key: 'ultima_compra', label: 'Última compra', fmt: 'date' },
  ],
  tool: [
    { key: 'codigo', label: 'Código' },
    { key: 'condicion', label: 'Condición' },
    { key: 'ultimo_mantenimiento', label: 'Último mantenimiento', fmt: 'date' },
    { key: 'costo_adquisicion', label: 'Costo de adquisición', fmt: 'currency' },
    { key: 'costo_mantenimiento', label: 'Costo de mantenimiento', fmt: 'currency' },
  ],
  batch: [
    { key: 'codigo_lote', label: 'Código de lote' },
    { key: 'fecha', label: 'Fecha', fmt: 'date' },
    { key: 'tipo_producto', label: 'Tipo de producto' },
    { key: 'cantidad', label: 'Cantidad', fmt: 'qty' },
    { key: 'horas_trabajadas', label: 'Horas de trabajo', fmt: 'qty' },
    { key: 'costo', label: 'Costo', fmt: 'currency' },
    { key: 'precio_venta', label: 'Precio de venta', fmt: 'currency' },
  ],
  vaccine_record: [
    { key: 'vacuna', label: 'Vacuna' },
    { key: 'animal', label: 'Animal' },
    { key: 'fecha_aplicacion', label: 'Fecha de aplicación', fmt: 'date' },
    { key: 'fecha_vencimiento', label: 'Fecha de vencimiento', fmt: 'date' },
    { key: 'dosis', label: 'Dosis', fmt: 'qty' },
    { key: 'resultado', label: 'Resultado' },
    { key: 'costo_tratamiento', label: 'Costo', fmt: 'currency' },
  ],
  vaccine_dose: [
    { key: 'vacuna', label: 'Vacuna' },
    { key: 'animal', label: 'Animal' },
    { key: 'fecha_programada', label: 'Fecha programada', fmt: 'date' },
    { key: 'tipo_dosis', label: 'Tipo de dosis' },
    { key: 'estado', label: 'Estado' },
  ],
  csv_export: [
    { key: 'accion', label: 'Acción' },
    { key: 'action', label: 'Acción' },
    { key: 'modulo', label: 'Módulo' },
    { key: 'module', label: 'Módulo' },
    { key: 'row_count', label: 'Registros exportados' },
  ],
  export_request: [
    { key: 'modulo', label: 'Módulo' },
    { key: 'module', label: 'Módulo' },
    { key: 'row_count', label: 'Registros' },
    { key: 'requester', label: 'Solicitado por' },
  ],
}

const TYPE_TO_MODEL: Record<string, string> = {
  animal_created: 'animal',
  animal_updated: 'animal',
  animal_deleted: 'animal',
  supply_created: 'supply',
  supply_updated: 'supply',
  supply_deleted: 'supply',
  stock_low: 'supply',
  tool_created: 'tool',
  tool_updated: 'tool',
  tool_deleted: 'tool',
  batch_created: 'batch',
  batch_updated: 'batch',
  batch_deleted: 'batch',
  vaccine_created: 'vaccine_record',
  vaccine_updated: 'vaccine_record',
  vaccine_deleted: 'vaccine_record',
  csv_export_completado: 'csv_export',
  export_request_pending: 'export_request',
  export_request_approved: 'export_request',
  export_request_rejected: 'export_request',
}

// ── formatters ────────────────────────────────────────────────────────────────

const COP = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
})

const MODULE_DISPLAY: Record<string, string> = {
  animales: 'Animales',
  insumos: 'Insumos',
  herramientas: 'Herramientas',
  produccion: 'Producción',
  salud: 'Salud animal',
  exportacion: 'Exportación CSV',
  importacion: 'Importación CSV',
}

function stripZeros(str: string): string {
  const n = parseFloat(str)
  if (isNaN(n)) return str
  return n % 1 === 0 ? String(Math.round(n)) : str
}

function cap(str: string): string {
  return str ? str.charAt(0).toUpperCase() + str.slice(1) : str
}

function fmtField(v: unknown, fmt: Fmt = 'default', unit?: string): string {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'Sí' : 'No'
  const str = String(v)
  if (fmt === 'currency') {
    const n = parseFloat(str)
    return isNaN(n) ? cap(str) : COP.format(n)
  }
  if (fmt === 'date') {
    if (/^\d{4}-\d{2}-\d{2}T/.test(str)) {
      return new Date(str).toLocaleString('es-CO', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
      return new Date(`${str}T00:00:00`).toLocaleDateString('es-CO', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      })
    }
    return cap(str)
  }
  if (fmt === 'qty') {
    const num = stripZeros(str)
    return unit ? `${num} ${unit}` : num
  }
  // default: numeric → strip zeros, string → capitalize
  const asNum = parseFloat(str)
  if (!isNaN(asNum) && str.trim() !== '') return stripZeros(str)
  return cap(str)
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleString('es-CO', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function fieldLabel(key: string): string {
  const all = Object.values(MODEL_FIELDS).flat()
  return (
    all.find((f) => f.key === key)?.label ??
    key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
  )
}

// ── sub-components ────────────────────────────────────────────────────────────

type Change = { field: string; old_value: unknown; new_value: unknown }

function ChangesTable({ changes }: { changes: Change[] }) {
  return (
    <div className="rounded-lg border border-border overflow-hidden">
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-muted/60">
            <th className="px-3 py-2 text-left font-semibold text-muted-foreground">Campo</th>
            <th className="px-3 py-2 text-left font-semibold text-muted-foreground">Antes</th>
            <th className="px-3 py-2 text-left font-semibold text-muted-foreground">Después</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {changes.map((c, i) => (
            <tr key={i} className="bg-card">
              <td className="px-3 py-2 font-medium text-foreground">{fieldLabel(c.field)}</td>
              <td className="px-3 py-2 text-muted-foreground line-through">
                {fmtField(c.old_value)}
              </td>
              <td className="px-3 py-2 text-foreground font-medium">{fmtField(c.new_value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function FieldsGrid({ meta, schema }: { meta: Record<string, unknown>; schema: FieldDef[] }) {
  const unit = meta.unidad ? String(meta.unidad) : undefined

  // Build rows: schema-ordered known fields first, then any extra backend fields
  const schemaKeys = new Set(schema.map((f) => f.key))
  const extra = Object.keys(meta).filter((k) => !schemaKeys.has(k) && !ALWAYS_EXCLUDE.has(k))
  const allDefs: FieldDef[] = [...schema, ...extra.map((k) => ({ key: k, label: fieldLabel(k) }))]

  const rows: { label: string; value: string }[] = []
  for (const def of allDefs) {
    const v = meta[def.key]
    if (v === undefined || v === null || v === '') continue
    const isQty = QTY_FIELDS.has(def.key)
    const isModule = def.key === 'module' || def.key === 'modulo'
    const value = isModule
      ? (MODULE_DISPLAY[String(v)] ?? String(v))
      : fmtField(v, isQty ? 'qty' : def.fmt, isQty ? unit : undefined)
    rows.push({ label: def.label, value })
  }

  if (!rows.length) return null

  return (
    <div className="rounded-lg border border-border overflow-hidden divide-y divide-border">
      {rows.map((r) => (
        <div key={r.label} className="flex gap-3 px-4 py-2.5 bg-card">
          <span className="text-xs font-semibold text-muted-foreground w-36 shrink-0 pt-px">
            {r.label}
          </span>
          <span className="text-xs text-foreground flex-1 break-words">{r.value}</span>
        </div>
      ))}
    </div>
  )
}

// ── main component ────────────────────────────────────────────────────────────

interface Props {
  notification: AppNotification
  onClose: () => void
  /**
   * Deletes this notification (`DELETE /api/v1/notifications/{id}/`). The
   * caller owns its own list state, so it supplies the function that both
   * performs the request and removes the row; this modal only drives the
   * confirm step and surfaces a failure.
   */
  onDelete?: (id: string) => Promise<void>
}

export function NotificationDetailModal({ notification: initial, onClose, onDelete }: Props) {
  const navigate = useNavigate()
  const { isAdmin } = useRole()
  const [notif, setNotif] = useState<AppNotification>(initial)
  const [loading, setLoading] = useState(true)
  const [actionBusy, setActionBusy] = useState(false)
  const [actionDone, setActionDone] = useState<'approved' | 'rejected' | null>(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  // Why the live detail could not be read, when the server refused it (403).
  const [detailError, setDetailError] = useState<string | null>(null)

  useEffect(() => {
    fetchWithAuth(`/api/v1/notifications/${initial.id}/`)
      .then(async (r) => {
        if (!r.ok) await throwApiError(r)
        return r.json()
      })
      .then((data) => {
        if (data) {
          // merge: keep initial fields, overlay fresh metadata
          setNotif((prev) => ({
            ...prev,
            ...data,
            metadata: {
              ...(prev.metadata ?? {}),
              ...(data.metadata ?? {}),
            },
          }))
        }
      })
      .catch((e) => {
        // The detail of a tool notification reads the live row, which a plan
        // without Herramientas cannot open (403 `module_not_available`). The
        // list, mark-as-read and delete stay open, so the modal keeps what it
        // was given and says why the rest is missing, in the words of the
        // server. Any other failure keeps the modal as it always was: without
        // the extra detail and without a notice.
        if (e instanceof ApiError && e.status === 403) setDetailError(e.message)
      })
      .finally(() => setLoading(false))
  }, [initial.id])

  const exportId = (notif.metadata?.export_id as string) ?? null
  const isPendingExport = notif.type === 'export_request_pending'

  async function handleApprove() {
    if (!exportId) return
    setActionBusy(true)
    try {
      await approveExport(exportId)
      setActionDone('approved')
    } catch {
      setActionBusy(false)
    }
  }

  async function handleReject() {
    if (!exportId) return
    setActionBusy(true)
    try {
      await rejectExport(exportId)
      setActionDone('rejected')
    } catch {
      setActionBusy(false)
    }
  }

  async function handleDelete() {
    if (!onDelete) return
    setDeleteBusy(true)
    setDeleteError(null)
    try {
      await onDelete(notif.id)
      onClose()
    } catch (err) {
      setDeleteError(
        err instanceof Error
          ? err.message
          : 'No se pudo eliminar la notificación. Intenta de nuevo.',
      )
      setConfirmingDelete(false)
    } finally {
      setDeleteBusy(false)
    }
  }

  const meta = notif.metadata ?? {}
  const modelKey = (meta.model as string) ?? TYPE_TO_MODEL[notif.type] ?? ''
  const schema = MODEL_FIELDS[modelKey] ?? []
  // cambios = { campo: { antes, despues }, ... }
  const cambiosRaw = meta.cambios
  const changes: Change[] =
    cambiosRaw && typeof cambiosRaw === 'object' && !Array.isArray(cambiosRaw)
      ? Object.entries(cambiosRaw as Record<string, { antes: unknown; despues: unknown }>).map(
          ([field, { antes, despues }]) => ({ field, old_value: antes, new_value: despues }),
        )
      : []

  const isUpdate = notif.type.endsWith('_updated')
  const visibleKeys = Object.keys(meta).filter((k) => !ALWAYS_EXCLUDE.has(k))
  const hasDetail = visibleKeys.length > 0
  const route = MODULE_ROUTE[notif.type]

  const MODULE_LABEL: Record<string, string> = {
    animales: 'Animales',
    cultivos: 'Cultivos',
    insumos: 'Insumos',
    herramientas: 'Herramientas',
    produccion: 'Producción',
    salud: 'Salud animal',
  }
  function getTitle(): string {
    if (notif.type === 'csv_export_completado') {
      const mod = meta.module as string | undefined
      const label = mod ? (MODULE_LABEL[mod] ?? mod) : null
      return label ? `${label} exportado` : 'CSV exportado'
    }
    if (notif.type === 'csv_import_request') {
      const mod = meta.module as string | undefined
      const label = mod ? (MODULE_LABEL[mod] ?? mod) : null
      const done = getNotificationTitle(notif.type, notif.titulo)
      return label ? `${done}: ${label}` : done
    }
    return getNotificationTitle(notif.type, notif.titulo)
  }

  return (
    <div
      className="fixed inset-0 z-[400] flex items-end sm:items-center justify-center sm:p-4 bg-black/40"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="bg-card border border-border sm:rounded-2xl rounded-t-2xl shadow-2xl w-full max-w-lg
                      flex flex-col h-[100dvh] sm:h-auto sm:max-h-[90vh] animate-in fade-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <div className="flex items-start gap-3 px-5 py-4 border-b border-border shrink-0">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-foreground leading-snug">{getTitle()}</p>
            <p className="text-xs text-muted-foreground mt-0.5 leading-snug">{notif.message}</p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {loading && <Loader2 size={14} className="text-muted-foreground animate-spin" />}
            {onDelete && (
              <button
                onClick={() => {
                  setDeleteError(null)
                  setConfirmingDelete(true)
                }}
                aria-label="Eliminar notificación"
                className="w-7 h-7 rounded-md flex items-center justify-center
                           text-muted-foreground hover:bg-destructive-100 hover:text-destructive-900
                           transition-colors cursor-pointer"
              >
                <Trash2 size={15} />
              </button>
            )}
            <button
              onClick={onClose}
              aria-label="Cerrar"
              className="w-7 h-7 rounded-md flex items-center justify-center
                         text-muted-foreground hover:bg-muted hover:text-foreground
                         transition-colors cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* ── DELETE confirm / error ── */}
          {confirmingDelete && (
            <div className="rounded-xl border border-destructive-300 bg-destructive-100 px-4 py-3.5 space-y-3">
              <p className="text-xs text-destructive-900">
                ¿Eliminar esta notificación? No podrás deshacerlo.
              </p>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setConfirmingDelete(false)}
                  disabled={deleteBusy}
                  className="flex-1"
                >
                  Cancelar
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={handleDelete}
                  disabled={deleteBusy}
                  iconLeft={
                    deleteBusy ? (
                      <Loader2 size={12} className="animate-spin" />
                    ) : (
                      <Trash2 size={13} />
                    )
                  }
                  className="flex-1"
                >
                  Eliminar
                </Button>
              </div>
            </div>
          )}
          {deleteError && !confirmingDelete && (
            <p className="text-xs text-destructive-900">{deleteError}</p>
          )}

          {/* Datetime only (actor already in message) */}
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Clock size={12} className="shrink-0" />
            <span>{fmtDate(notif.created_at)}</span>
          </div>

          {/* ── EXPORT APPROVAL (admin only, pending requests) ── */}
          {isAdmin && isPendingExport && (
            <div className="rounded-xl border border-border bg-muted/40 px-4 py-3.5 space-y-3">
              {actionDone ? (
                <div
                  className={cn(
                    'flex items-center gap-2 text-sm font-semibold',
                    actionDone === 'approved'
                      ? 'text-green-600 dark:text-green-400'
                      : 'text-destructive',
                  )}
                >
                  {actionDone === 'approved' ? (
                    <>
                      <Check size={16} /> Exportación aprobada
                    </>
                  ) : (
                    <>
                      <XCircle size={16} /> Exportación rechazada
                    </>
                  )}
                </div>
              ) : (
                <>
                  <p className="text-xs text-muted-foreground">
                    El operador solicita exportar datos. Revisa y decide:
                  </p>
                  <div className="flex gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={handleReject}
                      disabled={actionBusy}
                      iconLeft={
                        actionBusy ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <XCircle size={13} />
                        )
                      }
                      className="flex-1"
                    >
                      Rechazar
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={handleApprove}
                      disabled={actionBusy}
                      iconLeft={
                        actionBusy ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <Check size={13} />
                        )
                      }
                      className="flex-1"
                    >
                      Aprobar
                    </Button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* ── The server refused the live detail (plan): say why, keep the rest ── */}
          {detailError && (
            <div
              role="alert"
              className="rounded-xl border border-border bg-muted/40 px-4 py-3.5 space-y-1"
            >
              <p className="text-xs font-semibold text-foreground">No se pudo cargar el detalle</p>
              <p className="text-xs text-muted-foreground">{detailError}</p>
            </div>
          )}

          {/* Skeleton while fetching */}
          {loading && !hasDetail && (
            <div className="space-y-3">
              <div className="h-3 w-16 bg-muted animate-pulse rounded" />
              <div className="rounded-lg border border-border overflow-hidden divide-y divide-border">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="flex gap-3 px-4 py-2.5 bg-card">
                    <div className="h-3 w-28 bg-muted animate-pulse rounded shrink-0" />
                    <div className="h-3 bg-muted animate-pulse rounded flex-1" />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── UPDATE: cambios primero (solo si existen) ── */}
          {isUpdate && !loading && changes.length > 0 && (
            <div className="space-y-3">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">
                Qué cambió
              </p>
              <ChangesTable changes={changes} />
            </div>
          )}

          {/* ── SNAPSHOT: estado del registro ── */}
          {hasDetail && !detailError && (
            <div className="space-y-3">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">
                {isUpdate ? 'Estado actual del registro' : 'Detalles'}
              </p>
              <FieldsGrid meta={meta} schema={schema} />
            </div>
          )}

          {/* ── NON-UPDATE: changes si existen (por si el backend los manda igualmente) ── */}
          {!isUpdate && changes.length > 0 && (
            <div className="space-y-3">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">
                Cambios registrados
              </p>
              <ChangesTable changes={changes} />
            </div>
          )}

          {!hasDetail && !loading && !isUpdate && !detailError && (
            <p className="text-xs text-muted-foreground italic">
              Sin detalles adicionales para esta notificación.
            </p>
          )}
        </div>

        {/* Footer */}
        {route && (
          <div className="px-5 py-3 border-t border-border bg-muted/40 shrink-0">
            <button
              onClick={() => {
                onClose()
                navigate(route)
              }}
              className={cn(
                'flex items-center gap-1.5 text-xs font-medium text-primary',
                'hover:underline cursor-pointer transition-colors',
              )}
            >
              <ExternalLink size={13} />
              Ver en módulo
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
