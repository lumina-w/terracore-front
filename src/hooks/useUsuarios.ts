import { useDataSynced } from './useDataSynced'
import { useState, useEffect, useCallback } from 'react'
import type { Usuario } from '@/features/usuarios/types'
import {
  getUsuarios,
  inviteUsuario,
  updateUsuario,
  deleteUsuario,
} from '@/features/usuarios/usuariosService'
import { TENANT_STATUS_CHANGED } from '@/lib/operation'

/** `limits.users` of /billing/status/ counts the team: ask for it again. */
function refreshLimits() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(TENANT_STATUS_CHANGED))
}

export function useUsuarios() {
  const [usuarios, setUsuarios] = useState<Usuario[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await getUsuarios()
      setUsuarios(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchData()
  }, [fetchData])
  useDataSynced(() => {
    void fetchData()
  })
  // A name or phone saved in the profile modal also changes this list.
  useEffect(() => {
    const reload = () => void fetchData()
    window.addEventListener('tc:profile-updated', reload)
    return () => window.removeEventListener('tc:profile-updated', reload)
  }, [fetchData])

  const invite = async (u: Usuario) => {
    const result = await inviteUsuario(u)
    await fetchData()
    refreshLimits()
    return result
  }

  const update = async (u: Usuario) => {
    const updated = await updateUsuario(u)
    setUsuarios((prev) => prev.map((r) => (r._uuid === updated._uuid ? updated : r)))
  }

  const remove = async (uuid: string) => {
    await deleteUsuario(uuid)
    setUsuarios((prev) => prev.filter((r) => r._uuid !== uuid))
    refreshLimits()
  }

  return { usuarios, loading, error, refetch: fetchData, invite, update, remove }
}
