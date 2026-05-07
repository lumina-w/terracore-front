import { useState, useEffect, useCallback } from 'react'
import type { Herramienta } from '@/features/herramientas/types'
import { getHerramientas, createHerramienta, updateHerramienta, deleteHerramienta } from '@/features/herramientas/herramientasService'

export function useHerramientas() {
  const [herramientas, setHerramientas] = useState<Herramienta[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refetch = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await getHerramientas()
      setHerramientas(data)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setError(msg)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refetch()
  }, [refetch])

  const create = async (h: Herramienta) => {
    try {
      await createHerramienta(h)
      await refetch()
    } catch (e) {
      throw e
    }
  }

  const update = async (h: Herramienta) => {
    try {
      await updateHerramienta(h)
      await refetch()
    } catch (e) {
      throw e
    }
  }

  const remove = async (uuid: string) => {
    try {
      await deleteHerramienta(uuid)
      await refetch()
    } catch (e) {
      throw e
    }
  }

  return { herramientas, loading, error, refetch, create, update, remove }
}
