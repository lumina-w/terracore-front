import { db } from '@/lib/db'

/**
 * A record whose facility is off cannot be changed:
 * - `inactive`: the facility is deactivated. The record cannot be edited until the
 *   facility is active again; it can still be deleted.
 * - `deleted`: the facility was deleted. The record is paused: it cannot be edited
 *   or deleted, and it no longer shows a facility (the relation is gone).
 *
 * The backend soft-deletes a facility and the sync pull then drops it from Dexie,
 * so a record pointing at a facility id that is not on the device is one whose
 * facility was deleted. That only holds once the device has facilities at all
 * (an empty table is a device that has not pulled them yet). A record with no
 * facility (from before facilities were mandatory) is never locked.
 */
export type FacilityLock = { kind: 'inactive' | 'deleted'; message: string }

export const FACILITY_DELETED_TIP =
  'La sede de este registro fue eliminada: queda en pausa y no se puede editar ni eliminar.'

export function facilityInactiveTip(name: string) {
  return `La sede ${name} está desactivada: actívala en Sedes para editar este registro.`
}

type FacilityLike = { id: string; name: string; is_active: boolean }

export function facilityLockOf(
  facilityId: string | null | undefined,
  facilities: readonly FacilityLike[],
): FacilityLock | null {
  if (!facilityId || facilities.length === 0) return null
  const f = facilities.find((x) => x.id === facilityId)
  if (!f) return { kind: 'deleted', message: FACILITY_DELETED_TIP }
  if (!f.is_active) return { kind: 'inactive', message: facilityInactiveTip(f.name) }
  return null
}

/** Whether the lock stops this action: deleting is only stopped by a deleted facility. */
export function blocks(lock: FacilityLock | null, action: 'edit' | 'delete'): boolean {
  if (!lock) return false
  return action === 'edit' || lock.kind === 'deleted'
}

/** Props that dim a locked row or card and give it the hover tip (`FacilityLockTooltip`). */
export function lockedRowProps(lock: FacilityLock | null): {
  'data-locked-tip'?: string
  'aria-disabled'?: true
} {
  return lock ? { 'data-locked-tip': lock.message, 'aria-disabled': true } : {}
}

/** Class that dims a locked row or card. */
export const LOCKED_ROW_CLASS = 'opacity-50'

export class FacilityLockedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FacilityLockedError'
  }
}

type LockedModel =
  | 'animals'
  | 'crops'
  | 'supplies'
  | 'tools'
  | 'production_batches'
  | 'purchases'
  | 'losses'
  | 'workers'
  | 'sales'
  | 'expenses'
  | 'work_logs'
  | 'payments'
  | 'vaccine_records'

async function facilityOfRecord(model: LockedModel, id: string): Promise<string | null> {
  if (model === 'vaccine_records') {
    // A vaccine record has no facility: it lives where its animal lives.
    const v = await db.vaccine_records.get(id)
    if (!v?.animal) return null
    return ((await db.animals.get(v.animal))?.facility as string | null | undefined) ?? null
  }
  const row = (await (db[model] as unknown as { get: (k: string) => Promise<unknown> }).get(id)) as
    { facility?: string | null } | undefined
  return row?.facility ?? null
}

/**
 * The last word before an edit or delete reaches Dexie or the outbox, whatever
 * screen sent it: throws `FacilityLockedError` when the record's stored facility
 * blocks the action.
 */
export async function assertFacilityAllows(
  model: LockedModel,
  id: string,
  action: 'edit' | 'delete',
): Promise<void> {
  const facilityId = await facilityOfRecord(model, id)
  if (!facilityId) return
  const known = (await db.facilities.toArray())
    .filter((f) => !f.deleted_at)
    .map((f) => ({ id: f.id, name: f.name, is_active: f.is_active }))
  const lock = facilityLockOf(facilityId, known)
  if (blocks(lock, action)) throw new FacilityLockedError(lock!.message)
}

export type FacilityRecordCount = { label: string; count: number }

/**
 * How many records of each module live in a facility, as the device has them:
 * what deleting it will pause. Vaccine records count through their animal.
 */
export async function countFacilityRecords(facilityId: string): Promise<FacilityRecordCount[]> {
  const live = <T extends { facility?: unknown; deleted_at?: unknown }>(rows: T[]) =>
    rows.filter((r) => r.facility === facilityId && !r.deleted_at)
  const animals = live(await db.animals.toArray())
  const animalIds = new Set(animals.map((a) => a.id))
  const vaccines = (await db.vaccine_records.toArray()).filter(
    (v) => !v.deleted_at && v.animal && animalIds.has(v.animal),
  )
  const counts: FacilityRecordCount[] = [
    { label: 'Animales', count: animals.length },
    { label: 'Registros de salud', count: vaccines.length },
    { label: 'Cultivos', count: live(await db.crops.toArray()).length },
    { label: 'Insumos', count: live(await db.supplies.toArray()).length },
    { label: 'Herramientas', count: live(await db.tools.toArray()).length },
    { label: 'Lotes de producción', count: live(await db.production_batches.toArray()).length },
    { label: 'Compras', count: live(await db.purchases.toArray()).length },
    { label: 'Pérdidas', count: live(await db.losses.toArray()).length },
  ]
  return counts.filter((c) => c.count > 0)
}
