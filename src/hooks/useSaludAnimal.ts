import { useMemo, useState, useEffect, useCallback } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { VacunaRecord, BackendVaccineRecord } from '@/features/salud-animal/types'
import {
  doseDecreasedOf,
  fromBackend,
  supplyDecreasedOf,
  toBackend,
  toBackendUpdate,
} from '@/features/salud-animal/saludService'
import { fetchWithAuth } from '@/services/auth'
import type { Usuario } from '@/features/usuarios/types'
import { db } from '@/lib/db'
import { offlineMutation } from '@/lib/offlineMutation'
import { pullFromServer } from '@/lib/sync'
import {
  dropEffect,
  effectId,
  isPendingCreation,
  setEffect,
  vaccineDiscount,
  vaccineDoseDiscount,
  vaccineReturn,
  type DoseShortage,
  type EffectLine,
} from '@/lib/localEffects'
import { useActiveFacility } from '@/context/facility-context'
import { useOnlineStatus } from './useOnlineStatus'

export type CreateVacunaResult = Awaited<ReturnType<typeof offlineMutation>> & {
  /**
   * The applied dose was not discounted because its supply did not have
   * enough stock. The record is saved all the same. Online it is what the
   * server answered (`dose_decreased`); queued offline, what this device shows.
   */
  doseShortage: DoseShortage | null
}

/**
 * The server moved the stock of one or two supplies in the same request that
 * created or deleted the record: pull it now, or Insumos keeps the old stock
 * until the next sync. A write queued offline gets the same from the push and
 * the pull that follows it.
 */
async function pullServerStock(): Promise<void> {
  try {
    await pullFromServer(fetchWithAuth)
  } catch (e) {
    // The record is saved all the same; the periodic sync brings the stock.
    console.warn('[TerraCore] pull after a vaccine record write failed', e)
  }
}

/**
 * What the server will discount when it creates the record from `payload`:
 * `supply_used` by `quantity_used`, and the applied dose from the `Vacuna`
 * supply named like the vaccine (never the same supply twice).
 */
async function creationEffect(
  payload: Record<string, unknown>,
): Promise<{ lines: EffectLine[]; short: DoseShortage | null }> {
  const dose = await vaccineDoseDiscount(payload)
  const explicit = await vaccineDiscount(payload.supply_used, payload.quantity_used, -1)
  return { lines: [...explicit, ...dose.lines], short: dose.short }
}

const VETS_CACHE_KEY = 'terracore_vets_cache'

function parseVetList(raw: unknown): Usuario[] {
  const arr: Record<string, unknown>[] = Array.isArray(raw)
    ? (raw as Record<string, unknown>[])
    : (((raw as Record<string, unknown>)?.results as Record<string, unknown>[] | undefined) ?? [])
  const list = arr.filter(
    (u) =>
      String(u.position ?? '')
        .trim()
        .toLowerCase() === 'veterinario',
  )
  const roleMap: Record<string, Usuario['rol']> = {
    admin: 'Administrador',
    operator: 'Operario',
    readonly: 'Colaborador',
  }
  return list.map((u) => ({
    _uuid: String(u.id ?? ''),
    id: String(u.code ?? ''),
    nombre: String(u.full_name ?? ''),
    rol: roleMap[String(u.role ?? '')] ?? 'Operario',
    correo: String(u.email ?? ''),
    telefono: String(u.phone ?? ''),
    position: String(u.position ?? '')
      .trim()
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase()),
    documento: String(u.documento ?? ''),
    company_direction: String(u.company_direction ?? ''),
    farm_name: String(u.farm_name ?? ''),
    nit: String(u.nit ?? ''),
    avatar: (u.avatar as string | null) ?? null,
    activo: Boolean(u.is_active ?? true),
    ultimoAcceso: String(u.last_login ?? ''),
    ingreso: String(u.date_joined ?? ''),
  }))
}

export function useSaludAnimal() {
  const isOnline = useOnlineStatus()
  const { facilityId } = useActiveFacility()
  const [vets, setVets] = useState<Usuario[]>([])
  const [error, setError] = useState<string | null>(null)

  // The record has no facility of its own: it follows its animal, same rule the
  // backend applies with `animal__facility` on /health/vaccines/.
  const rawRecords = useLiveQuery(async () => {
    const records = await db.vaccine_records.filter((r) => !r.deleted_at).toArray()
    if (!facilityId) return records
    const animals = await db.animals.filter((a) => !a.deleted_at).toArray()
    const inFacility = new Set(
      animals.filter((a) => String(a.facility ?? '') === facilityId).map((a) => a.id),
    )
    return records.filter((r) => inFacility.has(String(r.animal)))
  }, [facilityId])

  const vacunas = useMemo(
    () =>
      rawRecords
        ? (rawRecords as unknown as BackendVaccineRecord[]).map(fromBackend)
        : ([] as VacunaRecord[]),
    [rawRecords],
  )

  const loading = rawRecords === undefined

  const loadVets = useCallback(async () => {
    if (isOnline) {
      try {
        // fetchWithAuth renews an expired access token; a bare fetch would get a
        // 401 here and silently fall back to the cached list.
        const raw = await fetchWithAuth('/api/v1/auth/users/?position=veterinario').then((r) =>
          r.ok ? r.json() : null,
        )
        if (raw) {
          const mapped = parseVetList(raw)
          localStorage.setItem(VETS_CACHE_KEY, JSON.stringify(mapped))
          setVets(mapped)
          return
        }
      } catch {
        /* fall through to cache */
      }
    }
    try {
      const cached = localStorage.getItem(VETS_CACHE_KEY)
      if (cached) setVets(JSON.parse(cached) as Usuario[])
    } catch {
      /* no vets available offline */
    }
  }, [isOnline])

  useEffect(() => {
    loadVets().catch(() => {
      setError('No se pudieron cargar los veterinarios')
    })
  }, [loadVets])

  const refetch = useCallback(async () => {
    await loadVets()
  }, [loadVets])

  // The server owns the stock a vaccination moves: the POST (or `/sync/`, for a
  // record queued offline) discounts `supply_used` by `quantity_used` and the
  // applied dose from the `Vacuna` supply named like the vaccine, and says so in
  // `supply_decreased` and `dose_decreased`. Nothing here, and no screen,
  // adjusts a supply for a vaccination: the server would count it twice.
  const create = async (v: VacunaRecord): Promise<CreateVacunaResult> => {
    const record_id = v._uuid || crypto.randomUUID()
    const payload = toBackend(v) as Record<string, unknown>
    const result = await offlineMutation({
      model: 'vaccine_records',
      operation: 'create',
      record_id,
      payload: { ...payload, id: record_id },
      apiCall: () =>
        fetchWithAuth('/api/v1/health/vaccines/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
      isOnline,
    })
    if (result.offline) {
      // `/sync/` discounts both when it creates the record: show it now as a
      // provisional effect (`lib/localEffects.ts`). Computed before the effect
      // is written, so the stock the dose is checked against does not already
      // have this record's own discount taken out.
      const effect = await creationEffect(payload)
      await setEffect('vaccine_records', record_id, 'create', effect.lines)
      return { ...result, doseShortage: effect.short }
    }
    const data = result.success ? result.data : null
    const dose = doseDecreasedOf(data)
    // The answer names what was discounted but the supply rows on this device
    // are still the old ones.
    if (supplyDecreasedOf(data) || dose?.discounted) await pullServerStock()
    const short = dose && !dose.discounted && dose.reason === 'insufficient_stock'
    return {
      ...result,
      doseShortage: short
        ? {
            supply_id: dose.supply_id,
            supply_name: dose.supply_name,
            available: dose.available ?? 0,
            requested: dose.requested ?? 0,
            unit: dose.unit ?? '',
          }
        : null,
    }
  }

  // An edit moves no stock on the server: what a record discounted is fixed
  // when it is created. The one exception is on this device only: while the
  // creation still waits in the outbox, the edit is part of it, and the server
  // will discount the dose and the vaccine the edit left.
  const update = async (v: VacunaRecord, isAdmin = true) => {
    const payload = toBackendUpdate(v, isAdmin) as Record<string, unknown>
    const result = await offlineMutation({
      model: 'vaccine_records',
      operation: 'update',
      record_id: v._uuid,
      payload: { ...payload, id: v._uuid },
      apiCall: () =>
        fetchWithAuth(`/api/v1/health/vaccines/${v._uuid}/`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
      isOnline,
    })
    if (result.offline && (await isPendingCreation('vaccine_records', v._uuid))) {
      const own = await db.local_effects.get(effectId('vaccine_records', v._uuid, 'create'))
      // A creation the server already accepted (`sent`, edited again while its
      // push was in flight) keeps the effect it was accepted with.
      if (own?.state === 'sent') return
      const queued = await db.outbox
        .where('record_id')
        .equals(v._uuid)
        .and((e) => e.model === 'vaccine_records')
        .first()
      // Dropped first: the stock the dose is checked against must not already
      // have this record's own discount taken out.
      await dropEffect('vaccine_records', v._uuid, 'create')
      const effect = await creationEffect(queued?.payload ?? {})
      await setEffect('vaccine_records', v._uuid, 'create', effect.lines)
    }
  }

  const remove = async (uuid: string) => {
    // What the record discounted (`supply_used` and the dose), read before the
    // row goes: the server gives it back to each supply when it applies the
    // delete. Nothing to give back when the record never reached the server
    // (its creation is cancelled and its discount stops counting with it).
    const row = (await db.vaccine_records.get(uuid)) as Record<string, unknown> | undefined
    const toReturn = (await isPendingCreation('vaccine_records', uuid))
      ? []
      : await vaccineReturn(row)
    const result = await offlineMutation({
      model: 'vaccine_records',
      operation: 'delete',
      record_id: uuid,
      payload: { id: uuid, deleted_at: new Date().toISOString() },
      apiCall: () => fetchWithAuth(`/api/v1/health/vaccines/${uuid}/`, { method: 'DELETE' }),
      isOnline,
    })
    if (result.offline) await setEffect('vaccine_records', uuid, 'delete', toReturn)
    // The DELETE gives back what the create took, but answers 204 with no
    // stock: pull it now. A delete queued offline gets the same from the push
    // and the pull that follows it.
    if (result.success && !result.offline) await pullServerStock()
  }

  return { vacunas, vets, loading, error, refetch, create, update, remove }
}
