import { useState, useEffect, useCallback } from 'react'
import type { Crop, CropDraft } from '@/features/cultivos/types'
import { getCrops, createCrop, updateCrop, deleteCrop } from '@/features/cultivos/cultivosService'
import { useActiveFacility } from '@/context/facility-context'

export function useCultivos(enabled = true) {
  const { facilityId } = useActiveFacility()
  const [crops, setCrops] = useState<Crop[]>([])
  const [loading, setLoading] = useState(enabled)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async () => {
    if (!enabled) return
    setLoading(true)
    setError(null)
    try {
      setCrops(await getCrops(facilityId))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [enabled, facilityId])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  // Stamped on create the same way the offline hooks do it: without this a new
  // crop lands unassigned and vanishes from the list it was created in.
  const create = async (draft: CropDraft) => {
    const created = await createCrop({
      ...draft,
      facility: draft.facility ?? facilityId,
    })
    setCrops((prev) => [created, ...prev])
    return created
  }

  const update = async (id: string, draft: CropDraft) => {
    const updated = await updateCrop(id, draft)
    setCrops((prev) => prev.map((c) => (c.id === id ? updated : c)))
    return updated
  }

  const remove = async (id: string) => {
    await deleteCrop(id)
    setCrops((prev) => prev.filter((c) => c.id !== id))
  }

  return { crops, loading, error, refetch: fetchData, create, update, remove }
}
