import { useState, useEffect, useCallback } from 'react'
import type { Insumo } from '@/features/insumos/types'
import { getInsumos, createInsumo, updateInsumo, deleteInsumo, bulkDeleteInsumos, patchInsumoNote, adjustStock, StockReason } from '@/features/insumos/insumosService'

export function useInsumos() {
  const [insumos, setInsumos] = useState<Insumo[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refetch = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await getInsumos()
      setInsumos(data)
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

  const create = async (i: Insumo) => {
    const created = await createInsumo({ ...i, cantidad: 0 })
    if (i.cantidad > 0) {
      await adjustStock(created._uuid, 'entrada', i.cantidad, StockReason.INVENTARIO_INICIAL, StockReason.INVENTARIO_INICIAL)
    }
    await refetch()
  }

  const update = async (i: Insumo) => {
    await updateInsumo(i)
    await refetch()
  }

  const remove = async (uuid: string) => {
    await deleteInsumo(uuid)
    await refetch()
  }

  const bulkDelete = async (uuids: string[]) => {
    await bulkDeleteInsumos(uuids)
    await refetch()
  }

  const patchNote = async (uuid: string, nota: string) => {
    await patchInsumoNote(uuid, nota)
    await refetch()
  }

  const adjust = async (uuid: string, tipo: 'entrada' | 'salida', cantidad: number, nota: string, reason?: StockReason) => {
    await adjustStock(uuid, tipo, cantidad, nota, reason)
    await refetch()
  }

  return { insumos, loading, error, refetch, create, update, remove, bulkDelete, patchNote, adjust }
}
