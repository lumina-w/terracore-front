import { useState, useEffect, useCallback } from 'react'
import type { VacunaRecord, AnimalSimple } from '@/features/salud-animal/types'
import {
  getVacunas, getAnimalesSalud,
  createVacuna, updateVacuna, deleteVacuna,
} from '@/features/salud-animal/saludService'

export function useSaludAnimal() {
  const [vacunas, setVacunas] = useState<VacunaRecord[]>([])
  const [animales, setAnimales] = useState<AnimalSimple[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refetch = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [v, a] = await Promise.all([getVacunas(), getAnimalesSalud()])
      setVacunas(v)
      setAnimales(a)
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

  return { vacunas, animales, loading, error, refetch, create, update, remove }
}
