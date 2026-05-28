import { useState, useEffect, useCallback } from 'react'
import type { Usuario } from '@/features/usuarios/types'
import {
  getUsuarios, inviteUsuario, updateUsuario, deleteUsuario,
} from '@/features/usuarios/usuariosService'

export function useUsuarios() {
  const [usuarios, setUsuarios] = useState<Usuario[]>([])
  const [loading, setLoading]   = useState(true)
  const [error, setError]       = useState<string | null>(null)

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

  useEffect(() => { fetchData() }, [fetchData])

  const invite = async (u: Usuario) => {
    const result = await inviteUsuario(u)
    setUsuarios(prev => [result.user, ...prev])
    return result
  }

  const update = async (u: Usuario) => {
    const updated = await updateUsuario(u)
    setUsuarios(prev => prev.map(r => r._uuid === updated._uuid ? updated : r))
  }

  const remove = async (uuid: string) => {
    await deleteUsuario(uuid)
    setUsuarios(prev => prev.filter(r => r._uuid !== uuid))
  }

  return { usuarios, loading, error, refetch: fetchData, invite, update, remove }
}
