import { describe, it, expect } from 'vitest'
import {
  FALLBACK_ICON_STYLE,
  PRIORITY_MAP,
  TYPE_META,
  getNotificationIcon,
  getNotificationModule,
  getNotificationPriority,
  TYPE_TITLE,
  getNotificationTitle,
} from '@/features/notifications/notificationTypes'

// Mirrors `Notification.Type` in back/notifications/models.py (terracore-back
// @ bd20a78, 34 values): every value the backend can put in a notification's
// `type` field. Where they are emitted:
//   - notifications/signals.py: animal_*, supply_*, tool_*, batch_*, vaccine_*,
//     animal_enfermo, stock_low, dosis_completada
//   - notifications/services.py (scheduled): vacuna_hoy, vacuna_vencida,
//     stock_critico
//   - finance/signals.py: lote_sobrecosto
//   - notifications/views.py (CSV activity log): csv_export_completado,
//     csv_import_request
//   - exports/views.py: export_request_pending / _approved / _rejected
//   - core/management/commands/check_trial_notifications.py: trial_10_days,
//     trial_5_days, trial_expired, plan_recommended
// In the enum but emitted by nothing today: csv_import_approved,
// csv_import_rejected, welcome. They stay in the maps on purpose.
const BACKEND_TYPES = [
  'animal_created',
  'animal_updated',
  'animal_deleted',
  'animal_enfermo',
  'supply_created',
  'supply_updated',
  'supply_deleted',
  'tool_created',
  'tool_updated',
  'tool_deleted',
  'batch_created',
  'batch_updated',
  'batch_deleted',
  'lote_sobrecosto',
  'vaccine_created',
  'vaccine_updated',
  'vaccine_deleted',
  'dosis_completada',
  'vacuna_hoy',
  'vacuna_vencida',
  'stock_low',
  'stock_critico',
  'csv_export_completado',
  'csv_import_request',
  'csv_import_approved',
  'csv_import_rejected',
  'trial_10_days',
  'trial_5_days',
  'trial_expired',
  'plan_recommended',
  'welcome',
  'export_request_pending',
  'export_request_approved',
  'export_request_rejected',
]

describe('notification priority map', () => {
  it.each(BACKEND_TYPES)('has an explicit priority for backend type %s', (type) => {
    expect(PRIORITY_MAP[type]).toBeDefined()
  })

  it('does not carry the dead uppercase enum-name keys the backend never sends', () => {
    // Notification.Type values are always lowercase (e.g. "trial_expired");
    // TRIAL_EXPIRED etc. were the Python enum *names*, never a real `type`.
    expect(PRIORITY_MAP['TRIAL_EXPIRED']).toBeUndefined()
    expect(PRIORITY_MAP['TRIAL_10_DAYS']).toBeUndefined()
    expect(PRIORITY_MAP['TRIAL_5_DAYS']).toBeUndefined()
    expect(PRIORITY_MAP['PLAN_RECOMMENDED']).toBeUndefined()
  })

  it('falls back to operational for a type the backend does not emit', () => {
    expect(getNotificationPriority('tipo_inventado')).toBe('operational')
  })

  it.each([
    ['animal_enfermo', 'critical'],
    ['lote_sobrecosto', 'critical'],
    ['vacuna_vencida', 'critical'],
    ['stock_critico', 'critical'],
    ['dosis_completada', 'info'],
    ['vacuna_hoy', 'operational'],
    ['welcome', 'info'],
  ])('rates the previously-missing type %s as %s', (type, expected) => {
    expect(getNotificationPriority(type)).toBe(expected)
  })
})

describe('notification titles', () => {
  // csv_export_completado builds its title dynamically from the exported
  // module (see NotificationDetailModal.getTitle), so it is not in the map.
  const TITLE_TYPES = BACKEND_TYPES.filter((t) => t !== 'csv_export_completado')

  it.each(TITLE_TYPES)('has an explicit title for backend type %s', (type) => {
    expect(TYPE_TITLE[type]).toBeTruthy()
  })

  it.each([
    'animal_enfermo',
    'lote_sobrecosto',
    'dosis_completada',
    'vacuna_hoy',
    'vacuna_vencida',
    'stock_critico',
    'welcome',
  ])('has an explicit title for the previously-missing type %s', (type) => {
    expect(TYPE_TITLE[type]).toBeTruthy()
    expect(getNotificationTitle(type)).toBe(TYPE_TITLE[type])
  })

  it('uses the backend titulo when the type has no mapped title', () => {
    expect(getNotificationTitle('tipo_inventado', 'Un título del backend')).toBe(
      'Un título del backend',
    )
  })

  it('falls back to the raw type when neither a mapped title nor titulo exist', () => {
    expect(getNotificationTitle('tipo_inventado', '')).toBe('tipo_inventado')
    expect(getNotificationTitle('tipo_inventado')).toBe('tipo_inventado')
  })

  it('prefers the mapped title over titulo when both exist', () => {
    expect(getNotificationTitle('animal_enfermo', 'algo distinto')).toBe('Animal enfermo')
  })
})

describe('notification module / icon map', () => {
  const sorted = (xs: string[]) => [...xs].sort()

  it('has exactly the backend types: none missing, none the backend never emits', () => {
    expect(sorted(Object.keys(TYPE_META))).toEqual(sorted(BACKEND_TYPES))
  })

  it('keeps priority and title maps on the same set of types', () => {
    expect(sorted(Object.keys(PRIORITY_MAP))).toEqual(sorted(BACKEND_TYPES))
    const titled = sorted(BACKEND_TYPES.filter((t) => t !== 'csv_export_completado'))
    expect(sorted(Object.keys(TYPE_TITLE))).toEqual(titled)
  })

  it('does not carry the legacy names the old page map had and the backend never had', () => {
    for (const legacy of [
      'animal_updated_estado',
      'insumo_created',
      'movimiento_created',
      'herramienta_created',
      'lote_created',
      'lote_completado',
      'vacuna_registro_created',
      'dosis_programada_created',
      'stock_bajo',
      'csv_import_started',
      'TRIAL_EXPIRED',
      'PLAN_RECOMMENDED',
    ]) {
      expect(TYPE_META[legacy]).toBeUndefined()
    }
  })

  it.each(BACKEND_TYPES)('gives backend type %s a module, an icon and a color', (type) => {
    const style = getNotificationIcon(type)
    expect(getNotificationModule(type)).toBeDefined()
    expect(style.icon).not.toBe(FALLBACK_ICON_STYLE.icon)
    expect(style.bg).toMatch(/^bg-/)
    expect(style.color).toMatch(/^text-/)
  })

  it('groups the types the old page map left out under a module', () => {
    expect(getNotificationModule('lote_sobrecosto')).toBe('produccion')
    expect(getNotificationModule('animal_enfermo')).toBe('animales')
    expect(getNotificationModule('stock_critico')).toBe('insumos')
    expect(getNotificationModule('trial_expired')).toBe('suscripcion')
    expect(getNotificationModule('plan_recommended')).toBe('suscripcion')
    expect(getNotificationModule('welcome')).toBe('suscripcion')
  })

  it('uses the generic bell for a type it does not know', () => {
    expect(getNotificationIcon('tipo_inventado')).toEqual(FALLBACK_ICON_STYLE)
    expect(FALLBACK_ICON_STYLE.icon).toBe('bell')
    expect(getNotificationModule('tipo_inventado')).toBeUndefined()
  })

  it('has no em-dash in the Spanish labels', () => {
    for (const title of Object.values(TYPE_TITLE)) {
      expect(title).not.toContain('\u2014')
    }
  })
})
