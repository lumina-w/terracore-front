import { useEffect, useState } from 'react'
import { useEscapeToClose } from '@/hooks/useEscapeToClose'
import { ModalLayer } from '@/components/molecules/modal-layer'
import { ModalCloseButton } from '@/components/molecules/modal-close'
import { fmtQty } from '@/lib/quantity'
import { ArrowRight, Clock, FileDown, Loader2, Check, XCircle } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { withSearch } from '@/hooks/useInitialSearch'
import { cn } from '@/lib/utils'
import { fetchWithAuth } from '@/services/auth'
import { ApiError, throwApiError } from '@/lib/apiError'
import type { AppNotification } from '@/hooks/useNotifications'
import { useRole } from '@/hooks/useRole'
import { approveExport, rejectExport } from '@/services/exportRequest'
import { Button } from '@/components/ui/button'
import { CancelButton, DeleteButton } from '@/components/ui/action-buttons'
import { Icon } from '@/components/ui/icon'
import { navIconForRoute } from '@/components/layout/navigation'
import { Notice } from '@/components/molecules/notice'
import {
  ACTIVITY_MODULE_LABEL,
  getActivitySummary,
  getNotificationIcon,
  getNotificationModule,
  getNotificationPriority,
  getNotificationTitle,
  groupedItems,
  isGroupedActivity,
  isImportActivity,
  PRIORITY_STYLE,
  type NotificationPriority,
} from '@/features/notifications/notificationTypes'
import { useToast } from '@/hooks/useToast'

const PRIORITY_LABEL: Record<NotificationPriority, string> = {
  critical: 'Crítica',
  operational: 'Operacional',
  info: 'Informativa',
}

const EYEBROW = 'text-2xs font-semibold tracking-[0.08em] text-muted-foreground uppercase'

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
  // The next-dose reminders open Salud Animal, whose first tab is Alertas.
  vacuna_hoy: '/salud-animal',
  vacuna_vencida: '/salud-animal',
  crop_created: '/cultivos',
  crop_updated: '/cultivos',
  crop_deleted: '/cultivos',
  facility_created: '/sedes',
  facility_updated: '/sedes',
  facility_deleted: '/sedes',
  facility_access_granted: '/sedes?accesos=1',
  facility_access_revoked: '/sedes?accesos=1',
  user_created: '/usuarios',
  user_updated: '/usuarios',
  user_deleted: '/usuarios',
  supplier_created: '/finanzas',
  supplier_updated: '/finanzas',
  supplier_deleted: '/finanzas',
  purchase_created: '/finanzas',
  purchase_updated: '/finanzas',
  purchase_deleted: '/finanzas',
  loss_created: '/finanzas',
  loss_updated: '/finanzas',
  loss_deleted: '/finanzas',
  plan_changed: '/suscripcion',
  operation_type_changed: '/suscripcion',
  payment_method_updated: '/suscripcion',
  payment_approved: '/suscripcion',
  payment_declined: '/suscripcion',
}

/**
 * Imports and exports speak of a module's records, not of a record of their own:
 * the button goes to that module (`metadata.module`), never back to Notificaciones.
 */
const ACTIVITY_MODULE_ROUTE: Record<string, string> = {
  animales: '/animales',
  cultivos: '/cultivos',
  insumos: '/insumos',
  herramientas: '/herramientas',
  produccion: '/produccion',
  salud: '/salud-animal',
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
  // Grouped and import entries: counts and labels are shown in their own block.
  'agrupado',
  'items',
  'source',
])

const MODEL_FIELDS: Record<string, FieldDef[]> = {
  animal: [
    { key: 'codigo', label: 'ID' },
    { key: 'tipo', label: 'Tipo' },
    { key: 'raza', label: 'Raza' },
    { key: 'peso_kg', label: 'Peso', fmt: 'qty' },
    { key: 'estado_salud', label: 'Estado de salud' },
    { key: 'ubicacion', label: 'Ubicación' },
    { key: 'fecha_nacimiento', label: 'Fecha de nacimiento', fmt: 'date' },
    { key: 'precio_compra', label: 'Precio de compra', fmt: 'currency' },
  ],
  supply: [
    { key: 'codigo', label: 'ID' },
    { key: 'categoria', label: 'Categoría' },
    { key: 'cantidad', label: 'Cantidad', fmt: 'qty' },
    { key: 'cantidad_minima', label: 'Stock mínimo', fmt: 'qty' },
    { key: 'proveedor', label: 'Proveedor' },
    { key: 'costo_unitario', label: 'Costo unitario', fmt: 'currency' },
    { key: 'ultima_compra', label: 'Última compra', fmt: 'date' },
  ],
  tool: [
    { key: 'codigo', label: 'ID' },
    { key: 'condicion', label: 'Condición' },
    { key: 'ultimo_mantenimiento', label: 'Último mantenimiento', fmt: 'date' },
    { key: 'costo_adquisicion', label: 'Costo de adquisición', fmt: 'currency' },
    { key: 'costo_mantenimiento', label: 'Costo de mantenimiento', fmt: 'currency' },
  ],
  batch: [
    { key: 'codigo_lote', label: 'ID de lote' },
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
  crop: [
    { key: 'codigo', label: 'ID' },
    { key: 'tipo', label: 'Tipo' },
    { key: 'variedad', label: 'Variedad' },
    { key: 'area_hectareas', label: 'Área (ha)', fmt: 'qty' },
    { key: 'fecha_siembra', label: 'Fecha de siembra', fmt: 'date' },
    { key: 'estado', label: 'Estado' },
    { key: 'nota', label: 'Nota' },
  ],
  facility: [
    { key: 'tipo', label: 'Tipo' },
    { key: 'direccion', label: 'Dirección' },
    { key: 'activa', label: 'Activa' },
  ],
  facility_access: [
    { key: 'usuario', label: 'Usuario' },
    { key: 'sede', label: 'Sede' },
  ],
  user: [
    { key: 'correo', label: 'Correo' },
    { key: 'rol', label: 'Rol' },
    { key: 'cargo', label: 'Cargo' },
    { key: 'activo', label: 'Activo' },
  ],
  supplier: [
    { key: 'nit', label: 'NIT' },
    { key: 'contacto', label: 'Contacto' },
    { key: 'telefono', label: 'Teléfono' },
    { key: 'correo', label: 'Correo' },
    { key: 'activo', label: 'Activo' },
  ],
  purchase: [
    { key: 'proveedor', label: 'Proveedor' },
    { key: 'fecha', label: 'Fecha', fmt: 'date' },
    { key: 'factura', label: 'Factura' },
    { key: 'estado', label: 'Estado' },
    { key: 'total', label: 'Total', fmt: 'currency' },
  ],
  loss: [
    { key: 'causa', label: 'Causa' },
    { key: 'valor_estimado', label: 'Valor estimado', fmt: 'currency' },
    { key: 'fecha', label: 'Fecha', fmt: 'date' },
    { key: 'descripcion', label: 'Descripción' },
  ],
  company: [
    { key: 'nombre_legal', label: 'Nombre legal' },
    { key: 'nit', label: 'NIT' },
    { key: 'direccion', label: 'Dirección' },
  ],
  tenant: [
    { key: 'plan_anterior', label: 'Plan anterior' },
    { key: 'plan_nuevo', label: 'Plan nuevo' },
    { key: 'tipo_anterior', label: 'Tipo anterior' },
    { key: 'tipo_nuevo', label: 'Tipo nuevo' },
  ],
  payment_method: [
    { key: 'marca', label: 'Marca' },
    { key: 'ultimos_cuatro', label: 'Últimos cuatro dígitos' },
  ],
  payment: [
    { key: 'estado', label: 'Estado' },
    { key: 'monto_cop', label: 'Monto', fmt: 'currency' },
    { key: 'referencia', label: 'Referencia' },
  ],
  csv_import: [
    { key: 'module', label: 'Módulo' },
    { key: 'row_count', label: 'Filas importadas' },
    { key: 'created', label: 'Creados' },
    { key: 'updated', label: 'Actualizados' },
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
  // The reminders speak of a vaccine record and carry its keys (`vacuna`,
  // `animal`, `fecha_vencimiento`: the next-dose date they are about).
  vacuna_hoy: 'vaccine_record',
  vacuna_vencida: 'vaccine_record',
  csv_import_request: 'csv_import',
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

/** The module in "Ir a ...", short enough that the action stays within three words. */
const GO_LABEL: Record<string, string> = {
  'Salud animal': 'Salud',
  'Exportación CSV': 'Exportaciones',
  'Importación CSV': 'Importaciones',
}

const MODULE_DISPLAY: Record<string, string> = {
  ...ACTIVITY_MODULE_LABEL,
  sedes: 'Sedes',
  usuarios: 'Usuarios',
  finanzas: 'Finanzas',
  empresa: 'Empresa',
  suscripcion: 'Suscripción',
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
  // Up to 3 decimals without trailing zeros ("1.250" -> "1,25"): quantities are decimal.
  return n % 1 === 0 ? String(Math.round(n)) : fmtQty(n)
}

function cap(str: string): string {
  return str ? str.charAt(0).toUpperCase() + str.slice(1) : str
}

function fmtField(v: unknown, fmt: Fmt = 'default', unit?: string): string {
  if (v === null || v === undefined || v === '') return '-'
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
    <div className="overflow-hidden rounded-xl border border-border">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border bg-background">
            <th className={cn('px-3.5 py-2 text-left', EYEBROW)}>Campo</th>
            <th className={cn('px-3.5 py-2 text-left', EYEBROW)}>Antes</th>
            <th className={cn('px-3.5 py-2 text-left', EYEBROW)}>Después</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-muted">
          {changes.map((c, i) => (
            <tr key={i} className="bg-white">
              <td className="px-3.5 py-2.5 font-medium text-foreground">{fieldLabel(c.field)}</td>
              <td className="px-3.5 py-2.5 text-muted-foreground line-through">
                {fmtField(c.old_value)}
              </td>
              <td className="px-3.5 py-2.5 font-semibold text-foreground">
                {fmtField(c.new_value)}
              </td>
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
    <div className="flex flex-col overflow-hidden rounded-xl border border-border">
      {rows.map((r) => (
        <div
          key={r.label}
          className="flex justify-between gap-3 border-b border-muted bg-white px-3.5 py-2.5 text-sm last:border-b-0"
        >
          <span className="text-muted-foreground">{r.label}</span>
          <strong className="text-right font-semibold break-words text-foreground">
            {r.value}
          </strong>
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
  /**
   * Runs instead of `onClose` when the user follows "Ir a …", so a caller that
   * opened this modal from a panel (the bell) can close that panel too.
   */
  onNavigate?: () => void
}

export function NotificationDetailModal({
  notification: initial,
  onClose,
  onDelete,
  onNavigate,
}: Props) {
  const navigate = useNavigate()
  const { isAdmin } = useRole()
  const [notif, setNotif] = useState<AppNotification>(initial)
  const [loading, setLoading] = useState(true)
  const [actionBusy, setActionBusy] = useState(false)
  const showToast = useToast()
  useEscapeToClose(onClose)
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
      showToast('Exportación aprobada')
    } catch (e) {
      setActionBusy(false)
      showToast(e instanceof Error ? e.message : 'No se pudo aprobar la exportación', 'error')
    }
  }

  async function handleReject() {
    if (!exportId) return
    setActionBusy(true)
    try {
      await rejectExport(exportId)
      setActionDone('rejected')
      showToast('Exportación rechazada')
    } catch (e) {
      setActionBusy(false)
      showToast(e instanceof Error ? e.message : 'No se pudo rechazar la exportación', 'error')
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

  const rawMeta = notif.metadata ?? {}
  const grouped = isGroupedActivity(rawMeta)
  const isImport = isImportActivity(notif.type, rawMeta)
  const items = grouped ? groupedItems(rawMeta) : []
  const summary = getActivitySummary(notif.type, rawMeta)
  // A grouped or import entry carries counts, not the fields of a record: its
  // `cantidad` is how many records, not a quantity with a unit, and an import's
  // `action` is a label for the log. They are shown in the summary block.
  const meta: Record<string, unknown> = grouped
    ? Object.fromEntries(Object.entries(rawMeta).filter(([k]) => k !== 'cantidad'))
    : isImport
      ? Object.fromEntries(Object.entries(rawMeta).filter(([k]) => k !== 'action'))
      : rawMeta
  // Imports are always read through the import schema, whichever `model` arrives.
  const modelKey = isImport
    ? 'csv_import'
    : ((meta.model as string) ?? TYPE_TO_MODEL[notif.type] ?? '')
  const schema = grouped ? [] : (MODEL_FIELDS[modelKey] ?? [])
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
  const hasDetail = visibleKeys.length > 0 || items.length > 0
  const activityModule = typeof meta.module === 'string' ? meta.module : undefined
  const activityRoute = activityModule ? ACTIVITY_MODULE_ROUTE[activityModule] : undefined
  const route = activityRoute ?? MODULE_ROUTE[notif.type]
  // "Ir a ..." lands on the list searched for the record; a deleted one, a group or an
  // import has no single record left to find.
  const recordTerm =
    notif.type.endsWith('_deleted') || isGroupedActivity(meta) || isImportActivity(notif.type, meta)
      ? null
      : [meta.codigo, meta.codigo_lote, meta.code, meta.nombre, meta.name].find(
          (v): v is string => typeof v === 'string' && v.trim() !== '',
        )

  const MODULE_LABEL = ACTIVITY_MODULE_LABEL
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

  const iconStyle = getNotificationIcon(notif.type)
  const priority = getNotificationPriority(notif.type)
  const moduleKey = getNotificationModule(notif.type)
  const moduleLabel = moduleKey ? MODULE_DISPLAY[moduleKey] : undefined
  const routeLabel =
    activityRoute && activityModule ? ACTIVITY_MODULE_LABEL[activityModule] : moduleLabel
  const showApproval = isAdmin && isPendingExport && !actionDone

  const spinner = <Loader2 size={16} className="animate-spin" />

  return (
    <ModalLayer className="z-[400] bg-primary-900/40 p-4" onBackdropClick={onClose}>
      <div className="flex max-h-[calc(100dvh-32px)] w-full max-w-[480px] flex-col rounded-2xl bg-white shadow-xl">
        {/* Header */}
        <div className="flex shrink-0 items-start gap-3.5 border-b border-border px-[22px] py-5">
          <span
            className={cn(
              'flex size-11 shrink-0 items-center justify-center rounded-xl',
              iconStyle.bg,
              iconStyle.color,
            )}
          >
            <Icon name={iconStyle.icon} size={22} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <p className="text-lg leading-snug font-bold text-foreground">{getTitle()}</p>
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <span
                aria-hidden="true"
                className={cn('size-2 shrink-0 rounded-pill', PRIORITY_STYLE[priority].dot)}
              />
              {PRIORITY_LABEL[priority]}
              {moduleLabel ? ` · ${moduleLabel}` : ''}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {loading && <Loader2 size={14} className="animate-spin text-muted-foreground" />}
          </div>
        </div>

        {/* Body */}
        <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-[22px] py-[18px]">
          <p className="m-0 text-md leading-[1.6] text-foreground">{notif.message}</p>
          {summary && <p className="m-0 text-sm font-semibold text-muted-foreground">{summary}</p>}

          {/* ── DELETE confirm / error ── */}
          {confirmingDelete && (
            <div className="flex flex-col gap-3 rounded-xl border border-destructive-300 bg-destructive-100 px-4 py-3.5">
              <p className="text-sm text-destructive-900">
                ¿Eliminar esta notificación? No podrás deshacerlo.
              </p>
              <div className="flex gap-2">
                <CancelButton
                  size="sm"
                  onClick={() => setConfirmingDelete(false)}
                  disabled={deleteBusy}
                  className="flex-1"
                />
                <DeleteButton
                  size="sm"
                  onClick={handleDelete}
                  loading={deleteBusy}
                  className="flex-1"
                />
              </div>
            </div>
          )}
          {deleteError && !confirmingDelete && (
            <p className="text-sm text-destructive-900">{deleteError}</p>
          )}

          {/* Datetime only (actor already in message) */}
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Clock size={12} className="shrink-0" />
            <span>{fmtDate(notif.created_at)}</span>
          </div>

          {/* ── EXPORT APPROVAL (admin only, pending requests) ── */}
          {isAdmin && isPendingExport && actionDone && (
            <Notice
              tone={actionDone === 'approved' ? 'success' : 'error'}
              icon={actionDone === 'approved' ? <Check size={16} /> : <XCircle size={16} />}
              className="font-semibold"
            >
              {actionDone === 'approved' ? 'Exportación aprobada' : 'Exportación rechazada'}
            </Notice>
          )}
          {showApproval && (
            <Notice tone="warning" icon={<FileDown size={16} className="shrink-0" />}>
              El operador solicita exportar datos. Revisa y decide:
            </Notice>
          )}

          {/* ── The server refused the live detail (plan): say why, keep the rest ── */}
          {detailError && (
            <div
              role="alert"
              className="flex flex-col gap-1 rounded-xl border border-border bg-background px-4 py-3.5"
            >
              <p className="text-sm font-semibold text-foreground">No se pudo cargar el detalle</p>
              <p className="text-xs text-muted-foreground">{detailError}</p>
            </div>
          )}

          {/* Skeleton while fetching */}
          {loading && !hasDetail && (
            <div className="flex flex-col gap-3">
              <div className="h-3 w-16 tc-skeleton rounded" />
              <div className="overflow-hidden rounded-xl border border-border">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="flex gap-3 border-b border-muted px-3.5 py-2.5 last:border-b-0"
                  >
                    <div className="h-3 w-28 shrink-0 tc-skeleton rounded" />
                    <div className="h-3 flex-1 tc-skeleton rounded" />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── UPDATE: cambios primero (solo si existen) ── */}
          {isUpdate && !loading && changes.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className={EYEBROW}>Qué cambió</p>
              <ChangesTable changes={changes} />
            </div>
          )}

          {/* ── GROUPED: the first labels of the records it covers ── */}
          {items.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className={EYEBROW}>Registros incluidos</p>
              <ul className="m-0 flex list-none flex-col overflow-hidden rounded-xl border border-border p-0">
                {items.map((label, i) => (
                  <li
                    key={`${i}-${label}`}
                    className="border-b border-muted bg-white px-3.5 py-2.5 text-sm text-foreground last:border-b-0"
                  >
                    {label}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* ── SNAPSHOT: estado del registro ── */}
          {visibleKeys.length > 0 && !detailError && (
            <div className="flex flex-col gap-2">
              <p className={EYEBROW}>{isUpdate ? 'Estado actual del registro' : 'Detalles'}</p>
              <FieldsGrid meta={meta} schema={schema} />
            </div>
          )}

          {/* ── NON-UPDATE: changes si existen (por si el backend los manda igualmente) ── */}
          {!isUpdate && changes.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className={EYEBROW}>Cambios registrados</p>
              <ChangesTable changes={changes} />
            </div>
          )}

          {!hasDetail && !loading && !isUpdate && !detailError && (
            <p className="text-sm text-muted-foreground italic">
              Sin detalles adicionales para esta notificación.
            </p>
          )}
        </div>

        {/* Footer */}
        {
          <div className="flex shrink-0 flex-wrap justify-end gap-2 rounded-b-2xl border-t border-border bg-background px-[22px] py-3.5">
            <ModalCloseButton onClick={onClose} />
            {onDelete && (
              <DeleteButton
                aria-label="Eliminar notificación"
                disabled={confirmingDelete}
                onClick={() => {
                  setDeleteError(null)
                  setConfirmingDelete(true)
                }}
              />
            )}
            {showApproval ? (
              <>
                <Button
                  variant="danger"
                  onClick={handleReject}
                  disabled={actionBusy}
                  iconLeft={actionBusy ? spinner : <XCircle size={16} />}
                >
                  Rechazar
                </Button>
                <Button
                  variant="primary"
                  onClick={handleApprove}
                  disabled={actionBusy}
                  iconLeft={actionBusy ? spinner : <Check size={16} />}
                >
                  Aprobar exportación
                </Button>
              </>
            ) : (
              route && (
                <Button
                  variant="primary"
                  iconLeft={
                    navIconForRoute(route) ? (
                      <Icon name={navIconForRoute(route)!} size={16} />
                    ) : (
                      <ArrowRight size={16} />
                    )
                  }
                  onClick={() => {
                    ;(onNavigate ?? onClose)()
                    navigate(withSearch(route, recordTerm))
                  }}
                >
                  {routeLabel ? `Ir a ${GO_LABEL[routeLabel] ?? routeLabel}` : 'Ir al módulo'}
                </Button>
              )
            )}
          </div>
        }
      </div>
    </ModalLayer>
  )
}
