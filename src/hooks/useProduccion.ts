import { useState, useEffect, useCallback } from 'react'
import type { LoteProd } from '@/features/produccion/types'
import { getLotes, createLote, updateLote, deleteLote, bulkDeleteLotes } from '@/features/produccion/produccionService'

export function useProduccion() {
  const [lotes, setLotes] = useState<LoteProd[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refetch = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await getLotes()
      setLotes(data)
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

  const create = async (l: LoteProd) => {
    await createLote(l)
    await refetch()
  }

  const update = async (l: LoteProd) => {
    await updateLote(l)
    await refetch()
  }

  const remove = async (uuid: string) => {
    setLotes(prev => prev.filter(l => l._uuid !== uuid))
    try {
      await deleteLote(uuid)
      await refetch()
    } catch (e) {
      await refetch()
      throw e
    }
  }

  const bulkDelete = async (uuids: string[]) => {
    const idSet = new Set(uuids)
    setLotes(prev => prev.filter(l => !idSet.has(l._uuid)))
    try {
      await bulkDeleteLotes(uuids)
    } catch (e) {
      await refetch()
      throw e
    }
  }

  return { lotes, loading, error, refetch, create, update, remove, bulkDelete }
}
