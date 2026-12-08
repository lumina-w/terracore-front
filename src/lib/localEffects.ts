import { db, type LocalEffect, type SyncModelKey } from '@/lib/db'
import { roundQty } from '@/lib/quantity'

/**
 * Cross-module effects, mirrored on the device.
 *
 * Some records move the stock of another module when the server applies them
 * (`backend/sync/services.py`). A production batch owns the stock of its lines
 * for its whole life: creating it consumes them (`_consume_batch_supplies`),
 * editing it takes or gives back the difference per supply
 * (`_settle_batch_supplies`) and deleting it gives everything back
 * (`_return_batch_supplies`). A vaccine record discounts its `supply_used` by
 * `quantity_used` and, for the applied dose, the `Vacuna` supply named like the
 * vaccine (`_discount_vaccine_stock`); deleting one gives both back
 * (`_return_vaccine_stock`). Offline, the user must see that at once in
 * Insumos, the Panel and the forms, so each of those writes a provisional
 * effect here, tied to the id of the record that causes it. The stock is the
 * server's to move: nothing here, and no screen, adjusts a supply by hand for
 * a batch or for a vaccination.
 *
 * The effect is an OVERLAY, never written into the supply row:
 *
 *   shown stock = row.quantity + sum of the effects that count
 *
 * That is what keeps it from being applied twice. The row keeps holding the
 * server's figure (plus the user's own manual adjustments, which have their own
 * mechanism, `quantity_base`), so when the batch syncs and the pull replaces
 * the row with the server's stock, which already has the consumption, the
 * overlay is dropped in the same pull and the figure is the server's. Writing
 * the delta into the row instead would send it to the server a second time as
 * a manual adjustment, and would leave it counted after the pull.
 *
 * Lifecycle of an effect:
 * - `pending`: counts only while its source record still has its entry in the
 *   outbox. A creation that is cancelled (created and deleted offline), a
 *   record the server rejects or one the pull overwrites loses its entry, and
 *   the effect stops counting by itself, which is the revert. `purgeEffects`
 *   then removes the leftover row.
 * - `sent`: the push was accepted, so the server applied the effect but the
 *   supply row on this device is still the old one. It keeps counting until a
 *   pull (started after it was sent) brings the supply (`settleSentEffects`).
 */

const EFFECT_MODELS: readonly SyncModelKey[] = ['production_batches', 'vaccine_records']

export type EffectLine = { supply_id: string; delta: number }

function num(v: unknown): number {
  const n = Number(v ?? 0)
  return Number.isFinite(n) ? n : 0
}

/** One pending effect per record and operation: a synced record edited and then deleted has two. */
export function effectId(model: SyncModelKey, id: string, op: LocalEffect['source_op']): string {
  return `${model}:${id}:${op}`
}

/** Merges lines of the same supply, drops the ones that move nothing. */
function normalize(lines: EffectLine[]): EffectLine[] {
  const acc = new Map<string, number>()
  for (const l of lines) acc.set(l.supply_id, (acc.get(l.supply_id) ?? 0) + l.delta)
  return [...acc.entries()]
    .map(([supply_id, delta]) => ({ supply_id, delta: roundQty(delta) }))
    .filter((l) => l.delta !== 0)
}

/**
 * What a batch consumes: every line of `supplies_used` with a `supply_id` and a
 * supply this device knows, grouped by supply, like the server does. A line
 * with no `supply_id` consumes nothing there.
 */
export async function batchConsumption(suppliesUsed: unknown): Promise<EffectLine[]> {
  const lines: EffectLine[] = []
  for (const item of Array.isArray(suppliesUsed)
    ? (suppliesUsed as Record<string, unknown>[])
    : []) {
    const supplyId = item?.supply_id
    if (typeof supplyId !== 'string' || !supplyId) continue
    const supply = await db.supplies.get(supplyId)
    if (!supply || supply.deleted_at) continue
    lines.push({ supply_id: supplyId, delta: -num(item.quantity) })
  }
  return normalize(lines)
}

/**
 * What the stock gets when the lines of a batch the server already has go from
 * `before` to `after`: the server takes what a supply went up by and gives
 * back what it went down by. `after` empty is the batch being deleted, which
 * gives everything back. Supplies this device does not know, or holds as
 * deleted, move nothing: the server gives nothing back to a deleted supply and
 * refuses to take from one.
 */
export async function batchDelta(before: unknown, after: unknown): Promise<EffectLine[]> {
  const was = await batchConsumption(before)
  const is = await batchConsumption(after)
  return normalize([...is, ...was.map((l) => ({ supply_id: l.supply_id, delta: -l.delta }))])
}

/** What a vaccine record discounts: `quantity_used` of `supply_used`, if both are set. */
export async function vaccineDiscount(
  supplyUsed: unknown,
  quantityUsed: unknown,
  sign: -1 | 1 = -1,
): Promise<EffectLine[]> {
  if (typeof supplyUsed !== 'string' || !supplyUsed || !num(quantityUsed)) return []
  const supply = await db.supplies.get(supplyUsed)
  // The server gives nothing back to a supply that was deleted, and cannot
  // discount one it does not have.
  if (!supply || supply.deleted_at) return []
  return normalize([{ supply_id: supplyUsed, delta: sign * num(quantityUsed) }])
}

/** Why a dose was left undiscounted: the supply that matched and what it lacked. */
export type DoseShortage = {
  supply_id: string
  supply_name: string
  available: number
  requested: number
  unit: string
}

type DoseRecord = {
  vaccine_name?: unknown
  dose?: unknown
  animal?: unknown
  supply_used?: unknown
  /** Set on rows of an offline import: the server leaves their dose alone. */
  skip_dose_discount?: unknown
}

/**
 * The supply the server takes the applied dose from: the mirror of
 * `match_dose_supply` (`backend/health/services.py`) over Dexie. A live supply
 * of category `vacuna` whose name is exactly the vaccine's. With several, the
 * one in the animal's facility wins, then the lowest `code`, then the lowest
 * id. This device only holds the supplies the user may see, which is the
 * server's own cut for a user restricted to some facilities.
 */
export async function matchDoseSupply(
  vaccineName: unknown,
  animalId: unknown,
): Promise<Row | undefined> {
  if (typeof vaccineName !== 'string' || !vaccineName) return undefined
  const candidates = (await db.supplies
    .filter((r) => !r.deleted_at && r.category === 'vacuna' && r.name === vaccineName)
    .toArray()) as Row[]
  if (candidates.length === 0) return undefined
  const animal = typeof animalId === 'string' && animalId ? await db.animals.get(animalId) : null
  const facility = (animal as Row | null | undefined)?.facility ?? null
  const scopedCandidates = facility
    ? candidates.filter((row) => (row.facility ?? null) === facility)
    : candidates
  if (scopedCandidates.length === 0) return undefined
  const rank = (row: Row): [number, string, string] => [
    (row.facility ?? null) === facility ? 0 : 1,
    String(row.code ?? ''),
    String(row.id),
  ]
  return [...scopedCandidates].sort((a, b) => {
    const [fa, ca, ia] = rank(a)
    const [fb, cb, ib] = rank(b)
    if (fa !== fb) return fa - fb
    if (ca !== cb) return ca < cb ? -1 : 1
    return ia < ib ? -1 : ia > ib ? 1 : 0
  })[0]
}

/**
 * What the server discounts for the applied dose when it creates a vaccine
 * record (`discount_vaccine_dose`), by the same rules: nothing without a dose
 * or a matching supply, nothing when that supply is the record's own
 * `supply_used` (never the same supply twice), and nothing when the stock this
 * device shows does not cover the dose. That last case never blocks the
 * record: `short` says what was missing so the screen can warn. Call it before
 * the record's own effect is written, so it is not counted against itself.
 */
export async function vaccineDoseDiscount(
  record: DoseRecord,
): Promise<{ lines: EffectLine[]; short: DoseShortage | null }> {
  const none = { lines: [], short: null }
  const dose = num(record.dose)
  if (!(dose > 0) || record.skip_dose_discount === true) return none
  const supply = await matchDoseSupply(record.vaccine_name, record.animal)
  if (!supply) return none
  const supplyId = String(supply.id)
  if (supplyId === record.supply_used) return none
  const available = (await shownQuantity(supplyId)) ?? 0
  if (available < dose) {
    return {
      lines: [],
      short: {
        supply_id: supplyId,
        supply_name: String(supply.name ?? ''),
        available,
        requested: dose,
        unit: String(supply.unit ?? ''),
      },
    }
  }
  return { lines: normalize([{ supply_id: supplyId, delta: -dose }]), short: null }
}

/**
 * What the server gives back when it deletes a vaccine record: `quantity_used`
 * to `supply_used` and `dose_quantity_used` to `dose_supply`, the two discounts
 * the record itself says it made. A record from before the dose was the
 * server's carries no `dose_supply` and gets nothing back for it.
 */
export async function vaccineReturn(row: Row | undefined): Promise<EffectLine[]> {
  if (!row) return []
  return normalize([
    ...(await vaccineDiscount(row.supply_used, row.quantity_used, 1)),
    ...(await vaccineDiscount(row.dose_supply, row.dose_quantity_used, 1)),
  ])
}

/** Saves the effect of a record (replacing its previous one), or removes it when it moves nothing. */
export async function setEffect(
  model: SyncModelKey,
  sourceId: string,
  op: LocalEffect['source_op'],
  lines: EffectLine[],
): Promise<void> {
  const id = effectId(model, sourceId, op)
  const clean = normalize(lines)
  if (clean.length === 0) {
    await db.local_effects.delete(id)
    return
  }
  await db.local_effects.put({
    id,
    source_model: model,
    source_id: sourceId,
    source_op: op,
    lines: clean,
    state: 'pending',
    created_at: new Date().toISOString(),
    sent_at: null,
  })
}

export async function dropEffect(
  model: SyncModelKey,
  sourceId: string,
  op: LocalEffect['source_op'],
): Promise<void> {
  await db.local_effects.delete(effectId(model, sourceId, op))
}

/** The outbox entry of a record that has not reached the server yet (its creation). */
export async function isPendingCreation(model: SyncModelKey, sourceId: string): Promise<boolean> {
  const entry = await db.outbox
    .where('record_id')
    .equals(sourceId)
    .and((e) => e.model === model)
    .first()
  return entry?.operation === 'create'
}

/**
 * An edit of a record whose creation still waits in the outbox: the server will
 * consume what the creation says when it applies it, so the effect is
 * recomputed from the edited lines instead of correcting the stock by hand.
 * Returns true when the edit was absorbed that way. A creation the server
 * already accepted (`sent`) is left alone: its effect is already the server's.
 */
export async function refreshCreationEffect(
  model: SyncModelKey,
  sourceId: string,
  lines: EffectLine[],
): Promise<boolean> {
  if (!(await isPendingCreation(model, sourceId))) return false
  const current = await db.local_effects.get(effectId(model, sourceId, 'create'))
  if (current?.state === 'sent') return true
  await setEffect(model, sourceId, 'create', lines)
  return true
}

/**
 * An edit, made offline, of a record the server already has. The server
 * applies the difference when the edit reaches it, against what it has
 * stored, and every edit made before that travels as one outbox entry: so the
 * difference of this edit is added to what the earlier ones already moved.
 *
 * Call `purgeEffects` before the edit is queued: what is left then in the
 * record's `update` effect is of an edit still waiting, not of one the server
 * rejected or the pull overwrote.
 */
export async function addUpdateEffect(
  model: SyncModelKey,
  sourceId: string,
  lines: EffectLine[],
): Promise<void> {
  const current = await db.local_effects.get(effectId(model, sourceId, 'update'))
  await setEffect(model, sourceId, 'update', [...(current?.lines ?? []), ...lines])
}

/**
 * True while the record still waits to be created or deleted on the server and
 * carries a provisional effect that the server will apply with it. An edit of
 * such a record is part of that same pending write: the effect follows it and
 * nothing has to be corrected by hand.
 */
export async function hasPendingEffect(
  model: SyncModelKey,
  sourceId: string,
  op: LocalEffect['source_op'],
): Promise<boolean> {
  const effect = await db.local_effects.get(effectId(model, sourceId, op))
  if (!effect || effect.state !== 'pending') return false
  return (await outboxKeys()).has(`${model}:${sourceId}`)
}

async function outboxKeys(): Promise<Set<string>> {
  const entries = await db.outbox.toArray()
  return new Set(entries.map((e) => `${e.model}:${e.record_id}`))
}

/**
 * The push was accepted: the server applied the effect. It stays counted until
 * a pull brings the supply (`settleSentEffects`), so the figure on screen does
 * not jump back in between.
 */
export async function markEffectSent(
  model: SyncModelKey,
  sourceId: string,
  op: string,
): Promise<void> {
  if (op !== 'create' && op !== 'update' && op !== 'delete') return
  const sentAt = new Date().toISOString()
  // A delete that follows offline edits travels as one entry: the server gives
  // back what it has stored, which is what the delete and those edits add up to.
  const ops: LocalEffect['source_op'][] = op === 'delete' ? ['delete', 'update'] : [op]
  for (const sourceOp of ops) {
    const id = effectId(model, sourceId, sourceOp)
    const effect = await db.local_effects.get(id)
    if (!effect) continue
    if (sourceOp === 'update') {
      // The record stays and can be edited again before the pull: the accepted
      // edit keeps counting under a key of its own and leaves the slot free.
      await db.local_effects.delete(id)
      await db.local_effects.put({
        ...effect,
        id: `${id}:${crypto.randomUUID()}`,
        state: 'sent',
        sent_at: sentAt,
      })
    } else {
      await db.local_effects.put({ ...effect, state: 'sent', sent_at: sentAt })
    }
  }
}

/** The effects that count right now: `sent` ones, and `pending` ones whose source is still queued. */
async function countingEffects(): Promise<LocalEffect[]> {
  const effects = await db.local_effects.toArray()
  if (effects.length === 0) return effects
  const queued = await outboxKeys()
  return effects.filter((e) => e.state === 'sent' || queued.has(`${e.source_model}:${e.source_id}`))
}

/** Stock delta per supply of every effect that counts. */
export async function provisionalDeltas(): Promise<Map<string, number>> {
  const deltas = new Map<string, number>()
  for (const effect of await countingEffects()) {
    for (const line of effect.lines) {
      deltas.set(line.supply_id, roundQty((deltas.get(line.supply_id) ?? 0) + line.delta))
    }
  }
  return deltas
}

type Row = Record<string, unknown>

/**
 * `supplies` with the provisional effects on top: the quantity the user should
 * see, never below zero, and the row marked as pending (`_dirty`) so the list
 * shows it is not on the server yet. Rows with no effect are returned as they
 * are. The quantity keeps the type it had (the server sends decimals as text).
 */
export function withProvisionalStock<T extends Row>(
  supplies: T[],
  deltas: Map<string, number>,
): T[] {
  if (deltas.size === 0) return supplies
  return supplies.map((row) => {
    const delta = deltas.get(String(row.id))
    if (!delta) return row
    const shown = Math.max(0, roundQty(num(row.quantity) + delta))
    return {
      ...row,
      quantity: typeof row.quantity === 'string' ? shown.toFixed(3) : shown,
      _dirty: true,
    }
  })
}

/**
 * The live supplies as the user sees them. Reads both tables, so a live query
 * that calls it refreshes when either changes.
 */
export async function readLiveSupplies(): Promise<Row[]> {
  const rows = (await db.supplies.filter((r) => !r.deleted_at).toArray()) as Row[]
  return withProvisionalStock(rows, await provisionalDeltas())
}

/** The stock of one supply as the user sees it (row plus effects), or undefined if there is no such row. */
export async function shownQuantity(supplyId: string): Promise<number | undefined> {
  const row = await db.supplies.get(supplyId)
  if (!row) return undefined
  const delta = (await provisionalDeltas()).get(supplyId) ?? 0
  return Math.max(0, roundQty(num(row.quantity) + delta))
}

/**
 * The part of a supply's stock that is the row's own: what is shown minus the
 * provisional effects. A manual adjustment is computed from the shown figure
 * but written on this one, so the effects are never folded into it.
 */
export async function provisionalDeltaOf(supplyId: string): Promise<number> {
  return (await provisionalDeltas()).get(supplyId) ?? 0
}

/** Supplies a set of lines would leave short, by what the device knows. */
export async function shortfalls(
  lines: EffectLine[],
): Promise<{ supply_id: string; available: number; requested: number }[]> {
  const out: { supply_id: string; available: number; requested: number }[] = []
  for (const l of lines) {
    if (l.delta >= 0) continue
    const available = await shownQuantity(l.supply_id)
    if (available !== undefined && available < -l.delta) {
      out.push({ supply_id: l.supply_id, available, requested: -l.delta })
    }
  }
  return out
}

/**
 * A supply's server figure reached this device (a pull, or an answer of the
 * server that carries its stock): the `sent` effects on it are in that figure
 * now. `before` limits it to effects sent before the figure was read, so one
 * sent after is not dropped by a pull that could not know it.
 */
export async function settleSentEffects(
  supplyIds: Iterable<string> | 'clean',
  before: string = new Date().toISOString(),
): Promise<void> {
  const effects = (await db.local_effects.toArray()).filter(
    (e) => e.state === 'sent' && (e.sent_at ?? '') <= before,
  )
  if (effects.length === 0) return
  let ids: Set<string>
  if (supplyIds === 'clean') {
    // Supplies this device holds no change of: their row is the server's, as the
    // pull left it. One with a change pending keeps its effects until it
    // syncs or the pull replaces its row.
    const queued = await outboxKeys()
    ids = new Set()
    for (const effect of effects) {
      for (const l of effect.lines) {
        const row = await db.supplies.get(l.supply_id)
        if (!row || (!row._dirty && !queued.has(`supplies:${l.supply_id}`))) ids.add(l.supply_id)
      }
    }
  } else {
    ids = new Set(supplyIds)
  }
  for (const effect of effects) {
    const left = effect.lines.filter((l) => !ids.has(l.supply_id))
    if (left.length === effect.lines.length) continue
    if (left.length === 0) await db.local_effects.delete(effect.id)
    else await db.local_effects.put({ ...effect, lines: left })
  }
}

/** Removes the effects that no longer count: a `pending` one whose source left the outbox. */
export async function purgeEffects(): Promise<void> {
  const effects = await db.local_effects.toArray()
  if (effects.length === 0) return
  const queued = await outboxKeys()
  for (const effect of effects) {
    if (effect.state === 'pending' && !queued.has(`${effect.source_model}:${effect.source_id}`)) {
      await db.local_effects.delete(effect.id)
    }
  }
}

export function isEffectModel(model: string): boolean {
  return (EFFECT_MODELS as readonly string[]).includes(model)
}
