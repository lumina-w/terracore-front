import { useState, useEffect, useCallback } from 'react'
import type { VacunaRecord } from '@/features/salud-animal/types'
import {
  getVacunas,
  createVacuna, updateVacuna, deleteVacuna,
} from '@/features/salud-animal/saludService'
import { getAuthHeader } from '@/services/auth'
import type { Usuario } from '@/features/usuarios/types'

export function useSaludAnimal() {
  const [vacunas, setVacunas] = useState<VacunaRecord[]>([])
  const [vets, setVets] = useState<Usuario[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refetch = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [vacunasData, vetsRaw] = await Promise.all([
        getVacunas(),
        fetch('/api/v1/auth/usuarios/?position=veterinario', { headers: getAuthHeader() }).then(r => r.ok ? r.json() : []),
      ])
      const rawList: Record<string, unknown>[] = (Array.isArray(vetsRaw) ? vetsRaw : (vetsRaw?.results ?? []))
        .filter((u: Record<string, unknown>) => String(u.position ?? '').trim().toLowerCase() === 'veterinario')
      const roleMap: Record<string, Usuario['rol']> = { admin: 'Administrador', operator: 'Operario', readonly: 'Colaborador' }
      const vetsData: Usuario[] = rawList.map(u => ({
        _uuid: String(u.id ?? ''),
        id: String(u.code ?? ''),
        nombre: String(u.full_name ?? ''),
        rol: roleMap[String(u.role ?? '')] ?? 'Operario',
        correo: String(u.email ?? ''),
        telefono: String(u.phone ?? ''),
        position: String(u.position ?? '').trim().toLowerCase().replace(/\b\w/g, c => c.toUpperCase()),
        documento: String(u.documento ?? ''),
        company_direction: String(u.company_direction ?? ''),
        farm_name: String(u.farm_name ?? ''),
        nit: String(u.nit ?? ''),
        avatar: (u.avatar as string | null) ?? null,
        activo: Boolean(u.is_active ?? true),
        ultimoAcceso: String(u.last_login ?? ''),
        ingreso: String(u.date_joined ?? ''),
      }))
      setVacunas(vacunasData)
      setVets(vetsData)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setVacunas([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { refetch() }, [refetch])

  const create = async (v: VacunaRecord) => {
    await createVacuna(v)
    await refetch()
  }

  const update = async (v: VacunaRecord, isAdmin = true) => {
    await updateVacuna(v, isAdmin)
    await refetch()
  }

  const remove = async (uuid: string) => {
    setVacunas(prev => prev.filter(v => v._uuid !== uuid))
    try {
      await deleteVacuna(uuid)
      await refetch()
    } catch (e) {
      await refetch()
      throw e
    }
  }

  return { vacunas, vets, loading, error, refetch, create, update, remove }
}
