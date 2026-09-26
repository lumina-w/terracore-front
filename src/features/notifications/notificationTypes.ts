/**
 * Single source of truth for how a notification type displays: its priority
 * (used for sorting/filtering/coloring in NotificacionesCampana.tsx and
 * NotificationsPage.tsx, which used to keep two copies of this map) and its
 * title (used by NotificationDetailModal.tsx). Every key here must exist as
 * a value of `Notification.Type` in `back/notifications/models.py` — the
 * backend never emits anything else, so a type not listed here falls back
 * to a safe default instead of silently mismatching.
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
  csv_import_request: 'Solicitud de importación CSV',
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

/**
 * Title for a notification: the mapped title for its type, or the backend's
 * own `titulo` (set by `notify_admins`/`_notify_tenant_admins` for most alert
 * types), or the raw type as a last resort instead of nothing at all.
 */
export function getNotificationTitle(type: string, titulo?: string | null): string {
  return TYPE_TITLE[type] ?? (titulo ? titulo : type)
}
