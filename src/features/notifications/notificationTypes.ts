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
 * instead of silently mismatching. Three of those values are in the enum but
 * nothing in the backend emits them today (`csv_import_approved`,
 * `csv_import_rejected`, `welcome`); they stay mapped because they are valid
 * choices of the column, so a row or a future emitter would not fall to the
 * generic fallback.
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
}

export function getNotificationPriority(type: string): NotificationPriority {
  return PRIORITY_MAP[type] ?? 'operational'
}

export const PRIORITY_STYLE: Record<NotificationPriority, { bg: string; dot: string }> = {
  critical: { bg: 'bg-red-50/50', dot: 'bg-red-400' },
  operational: { bg: 'bg-orange-50/40', dot: 'bg-orange-400' },
  info: { bg: 'bg-muted/60', dot: 'bg-slate-400' },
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
  trial_10_days: 'Trial: 10 días restantes',
  trial_5_days: 'Trial: 5 días restantes',
  trial_expired: 'Trial expirado',
  plan_recommended: 'Plan recomendado',
  welcome: 'Bienvenido a TerraCore',
}

// ── Module, icon and color ────────────────────────────────────────────────────

/** Section of the app a notification is about. Drives the page's module filter. */
export type NotificationModule =
  | 'animales'
  | 'insumos'
  | 'herramientas'
  | 'produccion'
  | 'salud'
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
