export const OPERATION_TYPES = ['ganadera', 'agricola', 'mixta'] as const

export type OperationType = (typeof OPERATION_TYPES)[number]

export const OPERATION_TYPE_LABEL: Record<OperationType, string> = {
  ganadera: 'Ganadera',
  agricola: 'Agrícola',
  mixta: 'Mixta',
}

export const OPERATION_TYPE_HINT: Record<OperationType, string> = {
  ganadera: 'Solo animales. Oculta el módulo de Cultivos.',
  agricola: 'Solo cultivos. Oculta Animales y Salud Animal.',
  mixta: 'Animales y cultivos en la misma cuenta.',
}

/**
 * Fired after the operation type changes, so every `useBilling` and
 * `useTenantStatus` instance reloads. They each hold their own state, and the
 * sidebar reads a different one than the screen that made the change.
 */
export const TENANT_STATUS_CHANGED = 'tc:tenant-status-changed'

/** Shown when a module is off because of what the tenant produces, not its plan. */
export const OPERATION_BLOCKED_MSG =
  'Módulo no disponible para tu tipo de operación. Cámbialo en Suscripción.'

export function isOperationType(value: string): value is OperationType {
  return (OPERATION_TYPES as readonly string[]).includes(value)
}

/**
 * Both default to visible while the status is unknown, so a slow request does
 * not blank out half the menu and then bring it back.
 *
 * `mixta` is the backend default, so a tenant nobody has classified yet keeps
 * seeing everything, which is the behaviour every tenant had before this axis
 * existed.
 */
export function showsAnimals(operationType: OperationType | null | undefined): boolean {
  return operationType !== 'agricola'
}

export function showsCrops(operationType: OperationType | null | undefined): boolean {
  return operationType !== 'ganadera'
}
