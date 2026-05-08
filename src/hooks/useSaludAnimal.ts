import { useState, useEffect, useCallback } from 'react'
import type { VacunaRecord, AnimalSimple } from '@/features/salud-animal/types'
import {
  getVacunas, getAnimalesSalud,
  createVacuna, updateVacuna, deleteVacuna,
} from '@/features/salud-animal/saludService'
import { getAuthHeader } from '@/services/auth'
import type { Usuario } from '@/features/usuarios/types'

export function useSaludAnimal() {
  const [vacunas, setVacunas] = useState<VacunaRecord[]>([])
  const [animales, setAnimales] = useState<AnimalSimple[]>([])
  const [vets, setVets] = useState<Usuario[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refetch = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [vacunasData, animalesData, vetsRaw] = await Promise.all([
        getVacunas(),
        getAnimalesSalud(),
        fetch('/api/v1/auth/users/?job_title=veterinario', { headers: getAuthHeader() }).then(r => r.ok ? r.json() : []),
      ])
      const vetsData: Usuario[] = Array.isArray(vetsRaw) ? vetsRaw : (vetsRaw?.results ?? [])
      setVacunas(vacunasData)
      setAnimales(animalesData)
      setVets(vetsData)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setVacunas([])
      setAnimales([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { refetch() }, [refetch])

  const create = async (v: VacunaRecord) => {
    await createVacuna(v)
    await refetch()
  }

  const update = async (v: VacunaRecord) => {
    await updateVacuna(v)
    await refetch()
  }

  const remove = async (uuid: string) => {
    await deleteVacuna(uuid)
    await refetch()
  }

  return { vacunas, animales, vets, loading, error, refetch, create, update, remove }
}
