import { describe, it, expect } from 'vitest'
import {
  PRIORITY_MAP,
  getNotificationPriority,
  TYPE_TITLE,
  getNotificationTitle,
} from '@/features/notifications/notificationTypes'

// Mirrors `Notification.Type` in back/notifications/models.py: every value
// the backend can actually put in a notification's `type` field.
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
