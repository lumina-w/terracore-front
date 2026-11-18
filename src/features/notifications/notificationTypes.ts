/**
 * Single source of truth for how a notification type displays. Three maps share
 * the same keys, and NotificationBell, NotificationsPage, NotificacionesCampana
 * and NotificationDetailModal read from here instead of keeping their own:
 *
 * - `PRIORITY_MAP`: priority (sorting, filtering, coloring).
 * - `TYPE_TITLE`: the Spanish label (used by NotificationDetailModal).
 * - `TYPE_META`: module (the page's module filter and icon) and the bell's
 *   icon and color.
 *
 * Every key must exist as a value of `Notification.Type` in
 * `back/notifications/models.py`, the only thing the backend ever puts in a
 * notification's `type`; a type not listed falls back to a safe default
 * instead of silently mismatching. Four of those values are in the enum but
 * nothing in the backend emits them today (`csv_import_approved`,
 * `csv_import_rejected`, `welcome` and `dosis_completada`, whose emitter went
 * with the retired vaccination subsystem); they stay mapped because they are
 * valid choices of the column, so a row or a future emitter would not fall to
 * the generic fallback.
 *
 * The activity types the backend added after that (crops, facilities, facility
 * access, users, suppliers, purchases, losses, company, plan, operation type and
 * payments) follow the same keys. The author's own copy of an event now arrives
 * too (`read: true`), so every type can show up for whoever did the action.
 *
 * `csv_import_request` is not a request: `POST /notifications/log-csv/` writes
 * it (action `importacion`) once an import has already been done, so its label
 * says the import was made. Nothing in the backend asks anyone to approve an
 * import.
 */

export type NotificationPriority = 'critical' | 'operational' | 'info'

export const PRIORITY_MAP: Record<string, NotificationPriority> = {
  // Animales
  animal_created: 'operational',
  animal_updated: 'operational',
  animal_deleted: 'critical',
  animal_enfermo: 'critical',
  // Insumos
  supply_created: 'operational',
  supply_updated: 'operational',
  supply_deleted: 'critical',
  stock_low: 'critical',
  stock_critico: 'critical',
  // Herramientas
  tool_created: 'operational',
  tool_updated: 'operational',
  tool_deleted: 'critical',
  // Producción
  batch_created: 'operational',
  batch_updated: 'operational',
  batch_deleted: 'critical',
  lote_sobrecosto: 'critical',
  // Salud animal
  vaccine_created: 'operational',
  vaccine_updated: 'operational',
  vaccine_deleted: 'critical',
  dosis_completada: 'info',
  vacuna_hoy: 'operational',
  vacuna_vencida: 'critical',
  // CSV / exportaciones
  csv_export_completado: 'info',
  csv_import_request: 'operational',
  csv_import_approved: 'operational',
  csv_import_rejected: 'critical',
  export_request_pending: 'operational',
  export_request_approved: 'operational',
  export_request_rejected: 'critical',
  // Trial / plan
  trial_10_days: 'info',
  trial_5_days: 'operational',
  trial_expired: 'critical',
  plan_recommended: 'info',
  welcome: 'info',
  // Cultivos
  crop_created: 'operational',
  crop_updated: 'operational',
  crop_deleted: 'critical',
  // Sedes y accesos
  facility_created: 'operational',
  facility_updated: 'operational',
  facility_deleted: 'critical',
  facility_access_granted: 'operational',
  facility_access_revoked: 'critical',
  // Usuarios
  user_created: 'operational',
  user_updated: 'operational',
  user_deleted: 'critical',
  password_changed: 'operational',
  // Finanzas
  supplier_created: 'operational',
  supplier_updated: 'operational',
  supplier_deleted: 'critical',
  purchase_created: 'operational',
  purchase_updated: 'operational',
  purchase_deleted: 'critical',
  loss_created: 'operational',
  loss_updated: 'operational',
  loss_deleted: 'critical',
  // Empresa, plan y pagos
  company_updated: 'operational',
  plan_changed: 'operational',
  operation_type_changed: 'info',
  payment_method_updated: 'info',
  payment_approved: 'info',
  payment_declined: 'critical',
  verification_approved: 'info',
  verification_rejected: 'critical',
}

export function getNotificationPriority(type: string): NotificationPriority {
  return PRIORITY_MAP[type] ?? 'operational'
}

export const PRIORITY_STYLE: Record<NotificationPriority, { bg: string; dot: string }> = {
  // Row tint of an unread notification: a step darker than the hover, so it reads apart.
  critical: { bg: 'bg-red-100/60', dot: 'bg-red-400' },
  operational: { bg: 'bg-orange-100/60', dot: 'bg-orange-400' },
  info: { bg: 'bg-muted', dot: 'bg-slate-400' },
}

// csv_export_completado is deliberately absent: NotificationDetailModal builds
// its title dynamically from the exported module instead of a static string.
export const TYPE_TITLE: Record<string, string> = {
  animal_created: 'Animal registrado',
  animal_updated: 'Animal actualizado',
  animal_deleted: 'Animal eliminado',
  animal_enfermo: 'Animal enfermo',
  supply_created: 'Insumo registrado',
  supply_updated: 'Insumo actualizado',
  supply_deleted: 'Insumo eliminado',
  stock_low: 'Stock bajo',
  stock_critico: 'Stock crítico',
  tool_created: 'Herramienta registrada',
  tool_updated: 'Herramienta actualizada',
  tool_deleted: 'Herramienta eliminada',
  batch_created: 'Lote creado',
  batch_updated: 'Lote actualizado',
  batch_deleted: 'Lote eliminado',
  lote_sobrecosto: 'Lote con sobrecosto',
  vaccine_created: 'Vacuna registrada',
  vaccine_updated: 'Vacuna actualizada',
  vaccine_deleted: 'Vacuna eliminada',
  dosis_completada: 'Dosis aplicada',
  vacuna_hoy: 'Vacuna programada para mañana',
  vacuna_vencida: 'Vacuna vencida',
  csv_import_request: 'Importación CSV realizada',
  csv_import_approved: 'Importación CSV aprobada',
  csv_import_rejected: 'Importación CSV rechazada',
  export_request_pending: 'Solicitud de exportación pendiente',
  export_request_approved: 'Exportación aprobada',
  export_request_rejected: 'Exportación rechazada',
  trial_10_days: 'Prueba gratuita: 10 días restantes',
  trial_5_days: 'Prueba gratuita: 5 días restantes',
  trial_expired: 'Prueba gratuita terminada',
  plan_recommended: 'Plan recomendado',
  welcome: 'Bienvenido a TerraCore',
  crop_created: 'Cultivo registrado',
  crop_updated: 'Cultivo actualizado',
  crop_deleted: 'Cultivo eliminado',
  facility_created: 'Sede creada',
  facility_updated: 'Sede actualizada',
  facility_deleted: 'Sede eliminada',
  facility_access_granted: 'Acceso a sede otorgado',
  facility_access_revoked: 'Acceso a sede retirado',
  user_created: 'Usuario creado',
  user_updated: 'Usuario actualizado',
  user_deleted: 'Usuario eliminado',
  password_changed: 'Contraseña actualizada',
  supplier_created: 'Proveedor registrado',
  supplier_updated: 'Proveedor actualizado',
  supplier_deleted: 'Proveedor eliminado',
  purchase_created: 'Compra registrada',
  purchase_updated: 'Compra actualizada',
  purchase_deleted: 'Compra eliminada',
  loss_created: 'Pérdida registrada',
  loss_updated: 'Pérdida actualizada',
  loss_deleted: 'Pérdida eliminada',
  company_updated: 'Datos de la empresa actualizados',
  plan_changed: 'Plan cambiado',
  operation_type_changed: 'Tipo de operación cambiado',
  payment_method_updated: 'Método de pago actualizado',
  payment_approved: 'Pago aprobado',
  payment_declined: 'Pago rechazado',
  verification_approved: 'Verificación aprobada',
  verification_rejected: 'Verificación rechazada',
}

// ── Module, icon and color ────────────────────────────────────────────────────

/** Section of the app a notification is about. Drives the page's module filter. */
export type NotificationModule =
  | 'animales'
  | 'cultivos'
  | 'insumos'
  | 'herramientas'
  | 'produccion'
  | 'salud'
  | 'sedes'
  | 'usuarios'
  | 'finanzas'
  | 'empresa'
  | 'importacion'
  | 'exportacion'
  | 'suscripcion'

type IconTone = 'primary' | 'success' | 'info' | 'warning' | 'orange' | 'destructive' | 'muted'

const ICON_TONE: Record<IconTone, { bg: string; color: string }> = {
  primary: { bg: 'bg-primary-100', color: 'text-primary' },
  success: { bg: 'bg-success-100', color: 'text-success-foreground' },
  info: { bg: 'bg-info-100', color: 'text-info-foreground' },
  warning: { bg: 'bg-warning-100', color: 'text-warning-foreground' },
  orange: { bg: 'bg-orange-100', color: 'text-orange-600' },
  destructive: { bg: 'bg-destructive-100', color: 'text-destructive-900' },
  muted: { bg: 'bg-muted', color: 'text-muted-foreground' },
}

export interface NotificationTypeMeta {
  module: NotificationModule
  /** lucide icon name, as `Icon` expects it (kebab-case). */
  icon: string
  tone: IconTone
}

export const TYPE_META: Record<string, NotificationTypeMeta> = {
  // Animales
  animal_created: { module: 'animales', icon: 'beef', tone: 'warning' },
  animal_updated: { module: 'animales', icon: 'beef', tone: 'warning' },
  animal_deleted: { module: 'animales', icon: 'beef', tone: 'warning' },
  animal_enfermo: { module: 'animales', icon: 'heart-pulse', tone: 'destructive' },
  // Insumos
  supply_created: { module: 'insumos', icon: 'package', tone: 'info' },
  supply_updated: { module: 'insumos', icon: 'package', tone: 'info' },
  supply_deleted: { module: 'insumos', icon: 'package', tone: 'info' },
  stock_low: { module: 'insumos', icon: 'alert-triangle', tone: 'warning' },
  stock_critico: { module: 'insumos', icon: 'alert-triangle', tone: 'destructive' },
  // Herramientas
  tool_created: { module: 'herramientas', icon: 'wrench', tone: 'muted' },
  tool_updated: { module: 'herramientas', icon: 'wrench', tone: 'muted' },
  tool_deleted: { module: 'herramientas', icon: 'wrench', tone: 'muted' },
  // Producción
  batch_created: { module: 'produccion', icon: 'layers', tone: 'success' },
  batch_updated: { module: 'produccion', icon: 'layers', tone: 'success' },
  batch_deleted: { module: 'produccion', icon: 'layers', tone: 'success' },
  lote_sobrecosto: { module: 'produccion', icon: 'trending-down', tone: 'destructive' },
  // Salud animal
  vaccine_created: { module: 'salud', icon: 'syringe', tone: 'primary' },
  vaccine_updated: { module: 'salud', icon: 'syringe', tone: 'primary' },
  vaccine_deleted: { module: 'salud', icon: 'syringe', tone: 'primary' },
  dosis_completada: { module: 'salud', icon: 'check', tone: 'success' },
  vacuna_hoy: { module: 'salud', icon: 'calendar-clock', tone: 'warning' },
  vacuna_vencida: { module: 'salud', icon: 'calendar-x', tone: 'destructive' },
  // CSV / exportaciones
  csv_import_request: { module: 'importacion', icon: 'file-up', tone: 'info' },
  csv_import_approved: { module: 'importacion', icon: 'check', tone: 'success' },
  csv_import_rejected: { module: 'importacion', icon: 'x-circle', tone: 'destructive' },
  csv_export_completado: { module: 'exportacion', icon: 'file-down', tone: 'info' },
  export_request_pending: { module: 'exportacion', icon: 'file-down', tone: 'info' },
  export_request_approved: { module: 'exportacion', icon: 'check', tone: 'success' },
  export_request_rejected: { module: 'exportacion', icon: 'x-circle', tone: 'destructive' },
  // Trial / plan
  // Cultivos
  crop_created: { module: 'cultivos', icon: 'sprout', tone: 'success' },
  crop_updated: { module: 'cultivos', icon: 'sprout', tone: 'success' },
  crop_deleted: { module: 'cultivos', icon: 'sprout', tone: 'success' },
  // Sedes y accesos
  facility_created: { module: 'sedes', icon: 'building-2', tone: 'primary' },
  facility_updated: { module: 'sedes', icon: 'building-2', tone: 'primary' },
  facility_deleted: { module: 'sedes', icon: 'building-2', tone: 'primary' },
  facility_access_granted: { module: 'sedes', icon: 'user-plus', tone: 'success' },
  facility_access_revoked: { module: 'sedes', icon: 'user-minus', tone: 'orange' },
  // Usuarios
  user_created: { module: 'usuarios', icon: 'user-plus', tone: 'info' },
  user_updated: { module: 'usuarios', icon: 'user', tone: 'info' },
  user_deleted: { module: 'usuarios', icon: 'user-minus', tone: 'info' },
  password_changed: { module: 'usuarios', icon: 'key-round', tone: 'info' },
  // Finanzas
  supplier_created: { module: 'finanzas', icon: 'truck', tone: 'muted' },
  supplier_updated: { module: 'finanzas', icon: 'truck', tone: 'muted' },
  supplier_deleted: { module: 'finanzas', icon: 'truck', tone: 'muted' },
  purchase_created: { module: 'finanzas', icon: 'shopping-cart', tone: 'info' },
  purchase_updated: { module: 'finanzas', icon: 'shopping-cart', tone: 'info' },
  purchase_deleted: { module: 'finanzas', icon: 'shopping-cart', tone: 'info' },
  loss_created: { module: 'finanzas', icon: 'trending-down', tone: 'destructive' },
  loss_updated: { module: 'finanzas', icon: 'trending-down', tone: 'destructive' },
  loss_deleted: { module: 'finanzas', icon: 'trending-down', tone: 'destructive' },
  // Empresa, plan y pagos
  company_updated: { module: 'empresa', icon: 'building', tone: 'primary' },
  plan_changed: { module: 'suscripcion', icon: 'sparkles', tone: 'primary' },
  operation_type_changed: { module: 'suscripcion', icon: 'tractor', tone: 'info' },
  payment_method_updated: { module: 'suscripcion', icon: 'credit-card', tone: 'info' },
  payment_approved: { module: 'suscripcion', icon: 'check', tone: 'success' },
  payment_declined: { module: 'suscripcion', icon: 'x-circle', tone: 'destructive' },
  verification_approved: { module: 'empresa', icon: 'shield-check', tone: 'success' },
  verification_rejected: { module: 'empresa', icon: 'shield-alert', tone: 'destructive' },
  // Trial / plan
  trial_10_days: { module: 'suscripcion', icon: 'clock', tone: 'warning' },
  trial_5_days: { module: 'suscripcion', icon: 'clock', tone: 'orange' },
  trial_expired: { module: 'suscripcion', icon: 'x-circle', tone: 'destructive' },
  plan_recommended: { module: 'suscripcion', icon: 'lightbulb', tone: 'primary' },
  welcome: { module: 'suscripcion', icon: 'sparkles', tone: 'primary' },
}

export interface NotificationIconStyle {
  icon: string
  bg: string
  color: string
}

/** Generic bell for a type the backend does not emit (or a newer one than this build knows). */
export const FALLBACK_ICON_STYLE: NotificationIconStyle = { icon: 'bell', ...ICON_TONE.muted }

export function getNotificationIcon(type: string): NotificationIconStyle {
  const meta = TYPE_META[type]
  return meta ? { icon: meta.icon, ...ICON_TONE[meta.tone] } : FALLBACK_ICON_STYLE
}

/** Module of a type, or `undefined` for one this build does not know. */
export function getNotificationModule(type: string): NotificationModule | undefined {
  return TYPE_META[type]?.module
}

/**
 * Title for a notification: the mapped title for its type, or the backend's
 * own `titulo` (set by `notify_admins`/`_notify_tenant_admins` for most alert
 * types), or the raw type as a last resort instead of nothing at all.
 */
export function getNotificationTitle(type: string, titulo?: string | null): string {
  return TYPE_TITLE[type] ?? (titulo ? titulo : type)
}

// ── Grouped and import entries ───────────────────────────────────────────────

/** Label of the `module` an import or export entry carries in its metadata. */
export const ACTIVITY_MODULE_LABEL: Record<string, string> = {
  animales: 'Animales',
  cultivos: 'Cultivos',
  insumos: 'Insumos',
  herramientas: 'Herramientas',
  produccion: 'Producción',
  salud: 'Salud animal',
}

type Meta = Record<string, unknown> | null | undefined

function num(v: unknown): number | null {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v
  return typeof n === 'number' && Number.isFinite(n) ? n : null
}

/**
 * A push of several records of one model and verb (`/sync/`, bulk actions) is
 * one entry with `metadata.agrupado`, the count in `cantidad` and the first
 * labels in `items`. It has no `nombre` or `codigo` of its own.
 */
export function isGroupedActivity(meta: Meta): boolean {
  return meta?.agrupado === true
}

/** The summary entry of a CSV import: `{action: 'importacion', module, row_count, ...}`. */
export function isImportActivity(type: string, meta: Meta): boolean {
  return type === 'csv_import_request' || meta?.action === 'importacion'
}

export function groupedItems(meta: Meta): string[] {
  const items = meta?.items
  return Array.isArray(items) ? items.filter((i): i is string => typeof i === 'string') : []
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

/**
 * The short line an entry without a name shows: "N registros" for a grouped
 * entry, "Importación de N filas en <módulo>" for an import. `null` for the
 * rest, which read fine from their `message`. It only reads the counts, never
 * `nombre` or `codigo`, which neither kind carries.
 */
export function getActivitySummary(type: string, meta: Meta): string | null {
  if (isImportActivity(type, meta)) {
    const created = num(meta?.created)
    const updated = num(meta?.updated)
    const rows =
      num(meta?.row_count) ??
      (created !== null || updated !== null ? (created ?? 0) + (updated ?? 0) : null)
    const mod = typeof meta?.module === 'string' ? meta.module : ''
    const label = ACTIVITY_MODULE_LABEL[mod] ?? mod
    const of = rows === null ? 'Importación' : `Importación de ${plural(rows, 'fila', 'filas')}`
    return label ? `${of} en ${label}` : of
  }
  if (isGroupedActivity(meta)) {
    const n = num(meta?.cantidad) ?? groupedItems(meta).length
    return n > 0 ? plural(n, 'registro', 'registros') : null
  }
  return null
}

/**
 * The line a list shows for an entry: the backend's `message`, or, when it came
 * empty, the summary of a grouped/import entry, or the title of its type. It
 * never reads `nombre` or `codigo`.
 */
export function getNotificationText(n: {
  type: string
  titulo?: string | null
  message?: string | null
  metadata?: Record<string, unknown> | null
}): string {
  if (n.message && n.message.trim()) return n.message
  return getActivitySummary(n.type, n.metadata) ?? getNotificationTitle(n.type, n.titulo)
}

/**
 * Every list of notifications on screen (the bell, the Notificaciones page) hears
 * when one of them marks notifications as read, so the unread rows and counts
 * change everywhere at once, with no reload. `ids` absent means all of them.
 */
export const NOTIFICATIONS_READ_EVENT = 'tc:notifications-read'

export function announceNotificationsRead(ids?: string[]) {
  window.dispatchEvent(new CustomEvent(NOTIFICATIONS_READ_EVENT, { detail: { ids } }))
}

export function onNotificationsRead(handler: (ids: string[] | undefined) => void): () => void {
  const listener = (e: Event) => handler((e as CustomEvent<{ ids?: string[] }>).detail?.ids)
  window.addEventListener(NOTIFICATIONS_READ_EVENT, listener)
  return () => window.removeEventListener(NOTIFICATIONS_READ_EVENT, listener)
}
