import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useActiveFacility } from '@/context/facility-context'
import { scopedToFacility } from '@/features/facilities/facilitiesService'
import type { Usuario } from '@/features/usuarios/types'
import { db } from '@/lib/db'
import type { WorkLog, Worker } from '@/features/finance/moneyTypes'

export type ModuleWorkSource = 'produccion' | 'salud' | 'personal'

export interface ModuleWorkEntry {
  id: string
  source: ModuleWorkSource
  userId: string
  workerId: string | null
  facility: string | null
  date: string
  hours: number
  activity: string
  batch: string | null
  healthEvent: string | null
  notes: string
  /** When the source record was created (ISO), empty when unknown. */
  createdAt: string
}

const EVENT_TYPE_LABEL: Record<string, string> = {
  vacunacion: 'Vacunación',
  tratamiento: 'Tratamiento',
  revision: 'Revisión',
  cambio_estado: 'Cambio de estado',
}

/**
 * Reads work hours registered on Producción (`production_batches`) and Salud Animal
 * (`vaccine_records`), scoped to the active facility.
 */
export function useModuleWorkHours(): ModuleWorkEntry[] {
  const { facilityId } = useActiveFacility()
  const batches = useLiveQuery(
    () => db.production_batches.filter((r) => !r.deleted_at && !r.voided_at).toArray(),
    [],
  )
  const healthEvents = useLiveQuery(
    () => db.vaccine_records.filter((r) => !r.deleted_at).toArray(),
    [],
  )
  const animals = useLiveQuery(() => db.animals.toArray(), [])

  return useMemo(() => {
    const out: ModuleWorkEntry[] = []
    const animalFacility = new Map(
      (animals ?? []).map((a) => [String(a.id), (a.facility as string | null) ?? null]),
    )

    for (const b of scopedToFacility(batches ?? [], facilityId)) {
      const hours = Number(b.hours_worked ?? 0)
      const userId = String(b.responsible ?? '')
      if (!userId || !(hours > 0)) continue
      const code = String(b.code ?? b.name ?? '').trim()
      const date = String(b.date ?? b.created_at ?? '').slice(0, 10)
      if (!date) continue
      out.push({
        id: `prod:${b.id}`,
        source: 'produccion',
        userId,
        workerId: null,
        facility: (b.facility as string | null) ?? null,
        date,
        hours,
        activity: code ? `Producción · ${code}` : 'Producción',
        batch: b.id,
        healthEvent: null,
        notes: String(b.notes ?? ''),
        createdAt: String(b.created_at ?? ''),
      })
    }

    for (const ev of healthEvents ?? []) {
      const evFacility =
        (typeof ev.facility === 'string' && ev.facility ? ev.facility : null) ??
        animalFacility.get(String(ev.animal ?? '')) ??
        null
      if (facilityId !== null && evFacility !== facilityId) continue
      const hours = Number(ev.hours_worked ?? 0)
      const userId = String(ev.responsible ?? '')
      if (!userId || !(hours > 0)) continue
      const kind = EVENT_TYPE_LABEL[String(ev.event_type ?? '')] ?? 'Salud animal'
      const code = String(ev.code ?? '').trim()
      const date = String(ev.applied_at ?? ev.created_at ?? '').slice(0, 10)
      if (!date) continue
      out.push({
        id: `salud:${ev.id}`,
        source: 'salud',
        userId,
        workerId: null,
        facility: evFacility,
        date,
        hours,
        activity: code ? `${kind} (${code})` : kind,
        batch: null,
        healthEvent: ev.id,
        notes: String(ev.notes ?? ''),
        createdAt: String(ev.created_at ?? ''),
      })
    }

    return out.sort((a, b) => b.date.localeCompare(a.date))
  }, [batches, healthEvents, animals, facilityId])
}

/**
 * Combines module work entries (Producción, Salud Animal) with manual work logs
 * and resolves each entry's `workerId` through `worker.user`.
 */
export function mergeWorkEntries(
  moduleEntries: ModuleWorkEntry[],
  workLogs: WorkLog[],
  workers: Worker[],
): ModuleWorkEntry[] {
  const workerByUser = new Map<string, string>()
  const userByWorker = new Map<string, string>()
  for (const w of workers) {
    if (w.user) {
      workerByUser.set(w.user, w.id)
      userByWorker.set(w.id, w.user)
    }
  }

  const resolvedModule = moduleEntries.map((e) => ({
    ...e,
    workerId: workerByUser.get(e.userId) ?? null,
  }))

  const resolvedLogs: ModuleWorkEntry[] = workLogs.map((l) => ({
    id: l.id,
    source: 'personal',
    userId: userByWorker.get(l.worker) ?? '',
    workerId: l.worker,
    facility: l.facility,
    date: l.date,
    hours: l.hours,
    activity: l.activity,
    batch: l.batch,
    healthEvent: l.healthEvent,
    notes: l.notes,
    createdAt: l.createdAt ?? '',
  }))

  return [...resolvedModule, ...resolvedLogs].sort((a, b) => b.date.localeCompare(a.date))
}

/**
 * Validates that a worker is linked to an active user in `Usuarios`, has logged in
 * (`last_login` when visible), and has recorded work hours.
 */
export function validateWorkerEligibility(
  workerId: string,
  workers: Worker[],
  usuarios: Usuario[],
  entries: ModuleWorkEntry[],
  facilityId?: string | null,
): { ok: true } | { ok: false; reason: string } {
  const worker = workers.find((w) => w.id === workerId)
  if (!worker || !worker.user) {
    return {
      ok: false,
      reason: 'El trabajador debe estar vinculado a un usuario registrado en Usuarios.',
    }
  }
  const user = usuarios.find((u) => u._uuid === worker.user && u.activo)
  if (!user) {
    return {
      ok: false,
      reason: 'El usuario vinculado no está activo o no existe en Usuarios.',
    }
  }
  if (user.ultimoAccesoVisible && !user.ultimoAcceso) {
    return {
      ok: false,
      reason: 'Este usuario aún no ha ingresado al sistema (sin inicio de sesión registrado).',
    }
  }
  const hasWorked = entries.some(
    (e) =>
      (e.source === 'produccion' || e.source === 'salud') &&
      e.hours > 0 &&
      (!facilityId || e.facility === facilityId) &&
      (e.workerId === worker.id || e.userId === worker.user),
  )
  if (!hasWorked) {
    return {
      ok: false,
      reason: 'Este usuario no tiene horas de trabajo registradas en Producción o Salud Animal.',
    }
  }
  return { ok: true }
}
